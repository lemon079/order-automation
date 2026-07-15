"use server";

import { createClient } from "@repo/shared/supabase/server";
import { revalidatePath } from "next/cache";
import { Tables } from "@repo/shared";

export type Product = Tables<"products">;

export async function getProductsForOrg(orgId: string): Promise<Product[]> {
    const supabase = await createClient();
    const { data: business } = await supabase
        .from("businesses")
        .select("id")
        .eq("organization_id", orgId)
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
    in_stock_quantity: number
) {
    const supabase = await createClient();
    
    // Auth Check
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { status: 401, message: "Unauthorized" };

    // Get Business
    const { data: business } = await supabase
        .from("businesses")
        .select("id")
        .eq("organization_id", orgId)
        .maybeSingle();
        
    if (!business) return { status: 404, message: "Business not found" };

    // Insert Product
    const { error } = await supabase
        .from("products")
        .insert({
            business_id: business.id,
            name,
            price,
            in_stock_quantity
        });

    if (error) {
        console.error("Error creating product:", error.message);
        return { status: 500, message: "Failed to create product" };
    }

    revalidatePath(`/org/${orgId}/products`);
    return { status: 200, message: "Product created successfully" };
}

export async function deleteProductAction(orgId: string, productId: string) {
    const supabase = await createClient();
    
    // Auth Check
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { status: 401, message: "Unauthorized" };

    // Delete Product
    const { error } = await supabase
        .from("products")
        .delete()
        .eq("id", productId);

    if (error) {
        console.error("Error deleting product:", error.message);
        return { status: 500, message: "Failed to delete product" };
    }

    revalidatePath(`/org/${orgId}/products`);
    return { status: 200, message: "Product deleted successfully" };
}

export async function importProductsAction(
    orgId: string,
    products: { name: string; price: number; in_stock_quantity: number }[]
) {
    const supabase = await createClient();
    
    // Auth Check
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { status: 401, message: "Unauthorized" };

    // Get Business
    const { data: business } = await supabase
        .from("businesses")
        .select("id")
        .eq("organization_id", orgId)
        .maybeSingle();
        
    if (!business) return { status: 404, message: "Business not found" };

    // Map products to insert array
    const insertData = products.map(p => ({
        business_id: business.id,
        name: p.name,
        price: p.price,
        in_stock_quantity: p.in_stock_quantity
    }));

    // Bulk Insert
    const { error } = await supabase
        .from("products")
        .insert(insertData);

    if (error) {
        console.error("Error importing products:", error.message);
        return { status: 500, message: "Failed to import products" };
    }

    revalidatePath(`/org/${orgId}/products`);
    return { status: 200, message: `${products.length} products imported successfully` };
}

export async function updateProductAction(
    orgId: string,
    productId: string,
    updates: { price?: number; in_stock_quantity?: number }
) {
    const supabase = await createClient();
    
    // Auth Check
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { status: 401, message: "Unauthorized" };

    const { error } = await supabase
        .from("products")
        .update(updates)
        .eq("id", productId);

    if (error) {
        console.error("Error updating product:", error.message);
        return { status: 500, message: "Failed to update product" };
    }

    revalidatePath(`/org/${orgId}/products`);
    return { status: 200, message: "Product updated successfully" };
}
