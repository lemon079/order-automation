import { getProducts, getBusinessType } from "@/app/actions/products";
import ProductsClient from "./products-client";

export const metadata = {
    title: "Products | Dashboard",
};

interface ProductsPageProps {
    params: Promise<{ orgId: string; businessId: string }>;
}

export default async function ProductsPage({ params }: ProductsPageProps) {
    const { orgId, businessId } = await params;
    const [initialProducts, businessType] = await Promise.all([
        getProducts(orgId, businessId),
        getBusinessType(orgId, businessId),
    ]);

    return (
        <ProductsClient
            initialProducts={initialProducts}
            orgId={orgId}
            businessId={businessId}
            businessType={businessType}
        />
    );
}
