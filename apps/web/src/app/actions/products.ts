"use server";

import { createClient } from "@repo/shared/supabase/server";
import { revalidatePath } from "next/cache";
import { Tables } from "@repo/shared";

export type Product = Tables<"products">;

/** Flexible, business-type-specific attributes packed into products.metadata (JSONB). */
export type ProductMetadata = Record<string, string | number | boolean | null>;

/** Returns the active business's type for an org (drives dynamic product columns/forms). */
export async function getBusinessTypeForOrg(orgId: string): Promise<string | null> {
    const supabase = await createClient();
    const { data: business } = await supabase
        .from("businesses")
        .select("business_type")
        .eq("organization_id", orgId)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
    return business?.business_type ?? null;
}

export async function getProductsForOrg(orgId: string): Promise<Product[]> {
    const supabase = await createClient();
    const { data: business } = await supabase
        .from("businesses")
        .select("id")
        .eq("organization_id", orgId)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();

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
    name: string,
    price: number,
    in_stock_quantity: number,
    metadata: ProductMetadata = {}
) {
    const supabase = await createClient();

    // Parallelize Auth Check and Get Business
    const [{ data: { user } }, { data: business }] = await Promise.all([
        supabase.auth.getUser(),
        supabase.from("businesses").select("id").eq("organization_id", orgId).order("created_at", { ascending: true }).limit(1).maybeSingle()
    ]);

    if (!user) return { status: 401, message: "Unauthorized" };
    if (!business) return { status: 404, message: "Business not found" };

    // Insert Product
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

export async function deleteProductAction(orgId: string, productId: string) {
    const supabase = await createClient();
    
    // Parallelize Auth Check and Get Business
    const [{ data: { user } }, { data: business }] = await Promise.all([
        supabase.auth.getUser(),
        supabase.from("businesses").select("id").eq("organization_id", orgId).order("created_at", { ascending: true }).limit(1).maybeSingle()
    ]);

    if (!user) return { status: 401, message: "Unauthorized" };
    if (!business) return { status: 404, message: "Business not found" };

    // Delete Product (Scoped to Tenant Business ID)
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
    products: { name: string; price: number; in_stock_quantity: number; metadata?: ProductMetadata }[]
) {
    const supabase = await createClient();

    // Parallelize Auth Check and Get Business
    const [{ data: { user } }, { data: business }] = await Promise.all([
        supabase.auth.getUser(),
        supabase.from("businesses").select("id").eq("organization_id", orgId).order("created_at", { ascending: true }).limit(1).maybeSingle()
    ]);

    if (!user) return { status: 401, message: "Unauthorized" };
    if (!business) return { status: 404, message: "Business not found" };

    // Map products to insert array (metadata packed per business type)
    const insertData = products.map(p => ({
        business_id: business.id,
        name: p.name,
        price: p.price,
        in_stock_quantity: p.in_stock_quantity,
        metadata: p.metadata ?? {}
    }));

    // Bulk Insert
    const { error } = await supabase
        .from("products")
        .insert(insertData);

    if (error) {
        console.error("Error importing products:", error.message);
        return { status: 500, message: "Failed to import products" };
    }

    revalidatePath(`/org/${orgId}/business/${business.id}/products`);
    return { status: 200, message: `${products.length} products imported successfully` };
}

export async function updateProductAction(
    orgId: string,
    productId: string,
    updates: { price?: number; in_stock_quantity?: number; metadata?: ProductMetadata }
) {
    const supabase = await createClient();
    
    // Parallelize Auth Check and Get Business
    const [{ data: { user } }, { data: business }] = await Promise.all([
        supabase.auth.getUser(),
        supabase.from("businesses").select("id").eq("organization_id", orgId).order("created_at", { ascending: true }).limit(1).maybeSingle()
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
