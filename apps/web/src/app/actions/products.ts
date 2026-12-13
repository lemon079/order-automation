"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Tables } from "@repo/shared";
import { ROUTES } from "@/lib/constants";
import { requireBusinessAccess } from "@/lib/auth/org-access";
import {
  validateImportRow,
  type ProductImportRow,
  type ProductImportResult,
  type ProductImportSkip,
} from "@/lib/product-import";

export type Product = Tables<"products">;

/** Flexible, business-type-specific attributes packed into products.metadata (JSONB). */
export type ProductMetadataScalar = string | number | boolean | null;
export type ProductMetadataValue =
  | ProductMetadataScalar
  | ProductMetadataScalar[]
  | Record<string, ProductMetadataScalar | ProductMetadataScalar[]>;
export type ProductMetadata = Record<string, ProductMetadataValue>;

const PG_INT_MAX = 2_147_483_647;
const MAX_IMPORT_ROWS = 500;

const productMetadataScalarSchema = z.union([
  z.string().max(1000),
  z.number().finite(),
  z.boolean(),
  z.null(),
]);

const productMetadataValueSchema = z.union([
  productMetadataScalarSchema,
  z.array(productMetadataScalarSchema).max(100),
  z.record(
    z.string().max(100),
    z.union([productMetadataScalarSchema, z.array(productMetadataScalarSchema).max(100)]),
  ),
]);

const productMetadataSchema = z.record(
  z.string().max(100),
  productMetadataValueSchema,
);

const createProductSchema = z.object({
  name: z.string().trim().min(1, "Product name is required").max(200, "Product name is too long"),
  price: z.number().finite().min(0, "Price cannot be negative").max(PG_INT_MAX, "Price is too large"),
  in_stock_quantity: z
    .number()
    .int("Stock quantity must be a whole number")
    .min(0, "Stock quantity cannot be negative")
    .max(PG_INT_MAX, "Stock quantity is too large"),
  metadata: productMetadataSchema.default({}),
});

const updateProductSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Product name cannot be empty")
      .max(200, "Product name is too long")
      .optional(),
    price: z
      .number()
      .finite()
      .min(0, "Price cannot be negative")
      .max(PG_INT_MAX, "Price is too large")
      .optional(),
    in_stock_quantity: z
      .number()
      .int("Stock quantity must be a whole number")
      .min(0, "Stock quantity cannot be negative")
      .max(PG_INT_MAX, "Stock quantity is too large")
      .optional(),
    metadata: productMetadataSchema.optional(),
  })
  .strict();

function accessError(reason: "unauthenticated" | "not_member" | "insufficient_role" | "business_not_found") {
  if (reason === "unauthenticated") return { status: 401, message: "Unauthorized" };
  if (reason === "business_not_found") return { status: 404, message: "Business not found" };
  return { status: 403, message: "Forbidden" };
}

/** Returns the business's type (drives the dynamic product columns/forms). */
export async function getBusinessType(orgId: string, businessId: string): Promise<string | null> {
  const access = await requireBusinessAccess(orgId, businessId);
  if (!access.authorized) return null;

  const { data: business } = await access.supabase
    .from("businesses")
    .select("business_type")
    .eq("id", access.businessId)
    .eq("organization_id", orgId)
    .maybeSingle();
  return business?.business_type ?? null;
}

export async function getProducts(orgId: string, businessId: string): Promise<Product[]> {
  const access = await requireBusinessAccess(orgId, businessId);
  if (!access.authorized) return [];

  const { data: products, error } = await access.supabase
    .from("products")
    .select("*")
    .eq("business_id", access.businessId)
    .order("name", { ascending: true });

  if (error) {
    console.error("Error fetching products:", error.message);
    return [];
  }

  return (products as Product[]) || [];
}

export async function createProductAction(
  orgId: string,
  businessId: string,
  name: string,
  price: number,
  in_stock_quantity: number,
  metadata: ProductMetadata = {},
) {
  const access = await requireBusinessAccess(orgId, businessId);
  if (!access.authorized) return accessError(access.reason);

  const parsed = createProductSchema.safeParse({
    name,
    price,
    in_stock_quantity,
    metadata,
  });
  if (!parsed.success) {
    return {
      status: 400,
      message: parsed.error.issues[0]?.message ?? "Invalid product details",
    };
  }

  const { error } = await access.supabase.from("products").insert({
    business_id: access.businessId,
    name: parsed.data.name,
    price: parsed.data.price,
    in_stock_quantity: parsed.data.in_stock_quantity,
    metadata: parsed.data.metadata,
  });

  if (error) {
    console.error("Error creating product:", error.message);
    return { status: 500, message: "Failed to create product" };
  }

  revalidatePath(ROUTES.products(orgId, access.businessId));
  return { status: 200, message: "Product created successfully" };
}

export async function deleteProductAction(orgId: string, businessId: string, productId: string) {
  const access = await requireBusinessAccess(orgId, businessId);
  if (!access.authorized) return accessError(access.reason);

  const { data: deleted, error } = await access.supabase
    .from("products")
    .delete()
    .eq("id", productId)
    .eq("business_id", access.businessId)
    .select("id");

  if (error) {
    console.error("Error deleting product:", error.message);
    return { status: 500, message: "Failed to delete product" };
  }

  if (!deleted || deleted.length === 0) {
    return { status: 404, message: "Product not found" };
  }

  revalidatePath(ROUTES.products(orgId, access.businessId));
  return { status: 200, message: "Product deleted successfully" };
}

export async function importProductsAction(
  orgId: string,
  businessId: string,
  rows: ProductImportRow[],
): Promise<ProductImportResult> {
  const access = await requireBusinessAccess(orgId, businessId);
  if (!access.authorized) {
    const err = accessError(access.reason);
    return { ...err, imported: 0, skipped: [] };
  }

  if (!Array.isArray(rows) || rows.length > MAX_IMPORT_ROWS) {
    return {
      status: 400,
      message: `You can import at most ${MAX_IMPORT_ROWS} products at a time.`,
      imported: 0,
      skipped: [],
    };
  }

  const insertData: {
    business_id: string;
    name: string;
    price: number;
    in_stock_quantity: number;
    metadata: ProductMetadata;
  }[] = [];
  const skipped: ProductImportSkip[] = [];

  for (const r of rows) {
    const result = validateImportRow(r);
    if (!result.ok) {
      skipped.push({ row: r.row, name: String(r.name ?? "").trim(), reason: result.reason });
      continue;
    }

    const checked = createProductSchema.safeParse(result.value);
    if (!checked.success) {
      skipped.push({
        row: r.row,
        name: String(r.name ?? "").trim(),
        reason: checked.error.issues[0]?.message ?? "Invalid product row",
      });
      continue;
    }

    insertData.push({
      business_id: access.businessId,
      name: checked.data.name,
      price: checked.data.price,
      in_stock_quantity: checked.data.in_stock_quantity,
      metadata: checked.data.metadata,
    });
  }

  if (insertData.length === 0) {
    return {
      status: 400,
      message: skipped.length
        ? `No products imported — all ${skipped.length} row(s) were invalid.`
        : "No products found in the file.",
      imported: 0,
      skipped,
    };
  }

  const { error } = await access.supabase.from("products").insert(insertData);

  if (error) {
    console.error("Error importing products:", error.message);
    return { status: 500, message: "Failed to import products", imported: 0, skipped };
  }

  revalidatePath(ROUTES.products(orgId, access.businessId));

  return {
    status: 200,
    message: skipped.length
      ? `Imported ${insertData.length} product(s); skipped ${skipped.length} invalid row(s).`
      : `${insertData.length} products imported successfully`,
    imported: insertData.length,
    skipped,
  };
}

export async function updateProductAction(
  orgId: string,
  businessId: string,
  productId: string,
  updates: {
    name?: string;
    price?: number;
    in_stock_quantity?: number;
    metadata?: ProductMetadata;
  },
): Promise<{ status: number; message: string }> {
  const access = await requireBusinessAccess(orgId, businessId);
  if (!access.authorized) return accessError(access.reason);

  const parsed = updateProductSchema.safeParse(updates);
  if (!parsed.success) {
    return {
      status: 400,
      message: parsed.error.issues[0]?.message ?? "Invalid product update",
    };
  }

  // Explicit column allowlist — never spread arbitrary client objects into UPDATE.
  const allowedUpdate: {
    name?: string;
    price?: number;
    in_stock_quantity?: number;
    metadata?: ProductMetadata;
  } = {};
  if (parsed.data.name !== undefined) allowedUpdate.name = parsed.data.name;
  if (parsed.data.price !== undefined) allowedUpdate.price = parsed.data.price;
  if (parsed.data.in_stock_quantity !== undefined) {
    allowedUpdate.in_stock_quantity = parsed.data.in_stock_quantity;
  }
  if (parsed.data.metadata !== undefined) allowedUpdate.metadata = parsed.data.metadata;

  if (Object.keys(allowedUpdate).length === 0) {
    return { status: 400, message: "No fields to update" };
  }

  const { data: updated, error } = await access.supabase
    .from("products")
    .update(allowedUpdate)
    .eq("id", productId)
    .eq("business_id", access.businessId)
    .select("id");

  if (error) {
    console.error("Error updating product:", error.message);
    return { status: 500, message: "Failed to update product" };
  }

  if (!updated || updated.length === 0) {
    return { status: 404, message: "Product not found" };
  }

  revalidatePath(ROUTES.products(orgId, access.businessId));
  return { status: 200, message: "Product updated successfully" };
}
