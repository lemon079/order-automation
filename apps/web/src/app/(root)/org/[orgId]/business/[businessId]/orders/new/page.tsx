import { getProductsForOrg } from "@/app/actions/products";
import OrderFormClient from "./order-form-client";

export const metadata = {
    title: "New Order | Dashboard",
};

interface NewOrderPageProps {
    params: Promise<{ orgId: string; businessId: string }>;
}

export default async function NewOrderPage({ params }: NewOrderPageProps) {
    const { orgId } = await params;
    const initialProducts = await getProductsForOrg(orgId);

    return <OrderFormClient initialProducts={initialProducts} orgId={orgId} />;
}
