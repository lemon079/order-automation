import { getProductsForOrg, getBusinessTypeForOrg } from "@/app/actions/products";
import ProductsClient from "./products-client";

export const metadata = {
    title: "Products | Dashboard",
};

interface ProductsPageProps {
    params: Promise<{ orgId: string; businessId: string }>;
}

export default async function ProductsPage({ params }: ProductsPageProps) {
    const { orgId } = await params;
    const [initialProducts, businessType] = await Promise.all([
        getProductsForOrg(orgId),
        getBusinessTypeForOrg(orgId),
    ]);

    return (
        <ProductsClient
            initialProducts={initialProducts}
            orgId={orgId}
            businessType={businessType}
        />
    );
}
