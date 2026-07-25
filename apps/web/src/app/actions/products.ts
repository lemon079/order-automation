"use server";

import { createClient } from "@repo/shared/supabase/server";
import { revalidatePath } from "next/cache";
import { Tables } from "@repo/shared";
import {
    validateImportRow,
    type ProductImportRow,
    type ProductImportResult,
    type ProductImportSkip,
} from "@/lib/product-import";

export type Product = Tables<"products">;

/** Flexible, business-type-specific attributes packed into products.metadata (JSONB). */
export type ProductMetadata = Record<string, string | number | boolean | null>;

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

/**
 * Resolve the business named in the route, confirming it belongs to `orgId`.
 *
 * Every action here takes the businessId from the URL rather than re-deriving
 * "the org's first business" — with two businesses under one org that silently
 * read and wrote the wrong one (the dashboard had the same bug; see
 * dashboard-client.tsx). RLS still confines everything to the caller's orgs,
 * so this is tenant *routing*, not the access check.
 */
async function resolveBusiness(
    supabase: SupabaseServerClient,
    orgId: string,
    businessId: string
) {
    const { data } = await supabase
        .from("businesses")
        .select("id")
        .eq("id", businessId)
        .eq("organization_id", orgId)
        .maybeSingle();
    return data;
}

/** Returns the business's type (drives the dynamic product columns/forms). */
export async function getBusinessType(orgId: string, businessId: string): Promise<string | null> {
    const supabase = await createClient();
    const { data: business } = await supabase
        .from("businesses")
        .select("business_type")
        .eq("id", businessId)
        .eq("organization_id", orgId)
        .maybeSingle();
    return business?.business_type ?? null;
}

export async function getProducts(orgId: string, businessId: string): Promise<Product[]> {
    const supabase = await createClient();
    const business = await resolveBusiness(supabase, orgId, businessId);
    if (!business) return [];

    const { data: products, error } = await supabase
        .from("products")
        .select("*")
        .eq("business_id", business.id)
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
    metadata: ProductMetadata = {}
) {
    const supabase = await createClient();

    const [{ data: { user } }, business] = await Promise.all([
        supabase.auth.getUser(),
        resolveBusiness(supabase, orgId, businessId),
    ]);

    if (!user) return { status: 401, message: "Unauthorized" };
    if (!business) return { status: 404, message: "Business not found" };

    const { error } = await supabase
        .from("products")
        .insert({
            business_id: business.id,
            name,
            price,
            in_stock_quantity,
            metadata
        });

    if (error) {
        console.error("Error creating product:", error.message);
        return { status: 500, message: "Failed to create product" };
    }

    revalidatePath(`/org/${orgId}/business/${business.id}/products`);
    return { status: 200, message: "Product created successfully" };
}

export async function deleteProductAction(orgId: string, businessId: string, productId: string) {
    const supabase = await createClient();

    const [{ data: { user } }, business] = await Promise.all([
        supabase.auth.getUser(),
        resolveBusiness(supabase, orgId, businessId),
    ]);

    if (!user) return { status: 401, message: "Unauthorized" };
    if (!business) return { status: 404, message: "Business not found" };

    const { error } = await supabase
        .from("products")
        .delete()
        .eq("id", productId)
        .eq("business_id", business.id);

    if (error) {
        console.error("Error deleting product:", error.message);
        return { status: 500, message: "Failed to delete product" };
    }

    revalidatePath(`/org/${orgId}/business/${business.id}/products`);
    return { status: 200, message: "Product deleted successfully" };
}

export async function importProductsAction(
    orgId: string,
    businessId: string,
    rows: ProductImportRow[]
): Promise<ProductImportResult> {
    const supabase = await createClient();

    const [{ data: { user } }, business] = await Promise.all([
        supabase.auth.getUser(),
        resolveBusiness(supabase, orgId, businessId),
    ]);

    if (!user) return { status: 401, message: "Unauthorized", imported: 0, skipped: [] };
    if (!business) return { status: 404, message: "Business not found", imported: 0, skipped: [] };

    // Validate per row: a bad line is reported and skipped, never fatal to the
    // rows around it.
    const insertData: { business_id: string; name: string; price: number; in_stock_quantity: number; metadata: ProductMetadata }[] = [];
    const skipped: ProductImportSkip[] = [];

    for (const r of rows) {
        const result = validateImportRow(r);
        if (!result.ok) {
            skipped.push({ row: r.row, name: String(r.name ?? "").trim(), reason: result.reason });
            continue;
        }
        insertData.push({ business_id: business.id, ...result.value });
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

    const { error } = await supabase.from("products").insert(insertData);

    if (error) {
        console.error("Error importing products:", error.message);
        return { status: 500, message: "Failed to import products", imported: 0, skipped };
    }

    revalidatePath(`/org/${orgId}/business/${business.id}/products`);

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
    updates: { price?: number; in_stock_quantity?: number; metadata?: ProductMetadata }
) {
    const supabase = await createClient();

    const [{ data: { user } }, business] = await Promise.all([
        supabase.auth.getUser(),
        resolveBusiness(supabase, orgId, businessId),
    ]);

    if (!user) return { status: 401, message: "Unauthorized" };
    if (!business) return { status: 404, message: "Business not found" };

    const { error } = await supabase
        .from("products")
        .update(updates)
        .eq("id", productId)
        .eq("business_id", business.id);

    if (error) {
        console.error("Error updating product:", error.message);
        return { status: 500, message: "Failed to update product" };
    }

    revalidatePath(`/org/${orgId}/business/${business.id}/products`);
    return { status: 200, message: "Product updated successfully" };
}
