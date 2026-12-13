import { getProducts } from "@/app/actions/products";
import OrderFormClient from "./order-form-client";

export const metadata = {
    title: "New Order | Dashboard",
};

interface NewOrderPageProps {
    params: Promise<{ orgId: string; businessId: string }>;
}

export default async function NewOrderPage({ params }: NewOrderPageProps) {
    const { orgId, businessId } = await params;
    const initialProducts = await getProducts(orgId, businessId);

    return <OrderFormClient initialProducts={initialProducts} orgId={orgId} businessId={businessId} />;
}
