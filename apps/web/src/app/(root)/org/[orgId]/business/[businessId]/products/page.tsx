import { getProductsForOrg } from "@/app/actions/products";
import ProductsClient from "./products-client";

export const metadata = {
    title: "Products | Dashboard",
};

interface ProductsPageProps {
    params: Promise<{ orgId: string; businessId: string }>;
}

export default async function ProductsPage({ params }: ProductsPageProps) {
    const { orgId } = await params;
    const initialProducts = await getProductsForOrg(orgId);

    return <ProductsClient initialProducts={initialProducts} orgId={orgId} />;
}
