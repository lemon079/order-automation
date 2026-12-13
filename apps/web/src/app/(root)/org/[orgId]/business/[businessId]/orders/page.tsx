'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Button, Card, CardContent, Badge, Skeleton, Popover, PopoverTrigger, PopoverContent, Calendar } from '@repo/ui';
import {
    Plus,
    Calendar as CalendarIcon,
    Package,
    Phone,
    ChevronRight,
    X,
    AlertCircle,
    RefreshCw,
} from 'lucide-react';
import { useOrders, formatDateTime, PhoneNumber } from '@repo/shared';
import type { Order } from '@repo/shared';
import { format } from 'date-fns';
import { cn } from '@repo/ui/lib/utils';
import { ORDER_STATUS_CONFIG, ROUTES } from '@/lib/constants';
import content from '@/lib/content.json';
import { OrderDetailsModal } from './order-details-modal';

const c = content.orders;

export default function OrdersPage() {
    const params = useParams();
    const orgId = params?.orgId as string;
    const businessId = params?.businessId as string;
    const [date, setDate] = useState<Date | undefined>(undefined);
    const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
    const { data, isLoading, isError, refetch } = useOrders({
        orgId,
        businessId,
        date: date ? format(date, 'yyyy-MM-dd') : undefined,
    });
    const orders = data?.orders ?? [];

    const getStatusConfig = (status: string) =>
        ORDER_STATUS_CONFIG[status] ?? { label: status, className: 'bg-gray-100 text-gray-700' };

    if (isLoading) {
        return <OrdersSkeleton />;
    }

    return (
        <div className="max-w-5xl mx-auto space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">{c.title}</h1>
                    <p className="text-muted-foreground mt-1">{c.subtitle}</p>
                </div>
                <div className="flex items-center gap-3">
                    <Popover>
                        <PopoverTrigger asChild>
                            <Button
                                variant={"outline"}
                                className={cn(
                                    "justify-start text-left font-normal",
                                    !date && "text-muted-foreground"
                                )}
                            >
                                <CalendarIcon className="mr-2 h-4 w-4" />
                                {date ? format(date, "PPP") : <span>Pick a date</span>}
                            </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="end">
                            <div className="flex items-center justify-between p-2 border-b">
                                <span className="text-sm font-medium">Filter by Date</span>
                                {date && (
                                    <Button variant="ghost" size="sm" onClick={() => setDate(undefined)} className="h-6 text-xs px-2">
                                        <X className="h-3 w-3 mr-1" /> Clear
                                    </Button>
                                )}
                            </div>
                            <Calendar
                                mode="single"
                                selected={date}
                                onSelect={setDate}
                            />
                        </PopoverContent>
                    </Popover>

                    <Button size="lg" className="shadow-sm hover:shadow-md transition-all" asChild>
                        <Link href={ROUTES.newOrder(orgId, businessId)}>
                            <Plus className="size-5 mr-2" />
                            {c.newOrderLabel}
                        </Link>
                    </Button>
                </div>
            </div>

            {isError ? (
                <Card className="border-destructive/40 bg-destructive/5">
                    <CardContent className="flex flex-col items-center justify-center py-12 text-center space-y-4">
                        <div className="bg-destructive/10 p-3 rounded-full">
                            <AlertCircle className="size-7 text-destructive" />
                        </div>
                        <div className="space-y-1 max-w-sm">
                            <h3 className="text-lg font-semibold">Failed to load orders</h3>
                            <p className="text-muted-foreground text-sm">
                                We couldn&apos;t fetch your orders right now. Check your connection and try again.
                            </p>
                        </div>
                        <Button variant="outline" onClick={() => void refetch()}>
                            <RefreshCw className="size-4 mr-2" />
                            Retry
                        </Button>
                    </CardContent>
                </Card>
            ) : orders.length === 0 ? (
                <EmptyState orgId={orgId} businessId={businessId} />
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {orders.map((order) => {
                        const status = getStatusConfig(order.status);

                        return (
                            <div
                                key={order.id}
                                role="button"
                                tabIndex={0}
                                onClick={() => setSelectedOrder(order)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        setSelectedOrder(order);
                                    }
                                }}
                                className="cursor-pointer rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                                <Card className="group hover:shadow-md transition-all duration-200 border-muted/60 hover:border-primary/20 h-full flex flex-col">
                                    <CardContent className="p-0 flex-1 flex flex-col">
                                        <div className="p-5 flex-1 space-y-4">
                                            <div className="flex items-start justify-between">
                                                <div className="flex items-center gap-3">
                                                    <div className="size-10 rounded-full bg-primary/10 flex items-center justify-center text-primary shrink-0">
                                                        <Package className="size-5" />
                                                    </div>
                                                    <div>
                                                        <div className="font-semibold text-lg hover:text-primary transition-colors line-clamp-1">
                                                            {order.customer_name}
                                                        </div>
                                                        <div className="flex items-center text-muted-foreground text-sm gap-2">
                                                            <Phone className="size-3" />
                                                            <PhoneNumber value={order.customer_phone} />
                                                        </div>
                                                    </div>
                                                </div>
                                                <Badge variant="outline" className={cn("px-3 py-1 font-medium border", status.className)}>
                                                    {status.label}
                                                </Badge>
                                            </div>

                                            <div className="pt-2">
                                                <div className="bg-muted/30 p-3 rounded-lg space-y-1.5 border border-transparent hover:border-border transition-colors">
                                                    <div className="text-xs text-muted-foreground uppercase tracking-wider font-medium flex items-center gap-1.5">
                                                        <div className="size-1.5 rounded-full bg-red-500" />
                                                        {c.addressLabels.dropoff}
                                                    </div>
                                                    <div className="text-sm font-medium line-clamp-2 leading-snug">
                                                        {order.dropoff_address}
                                                    </div>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="bg-muted/15 border-t p-4 flex justify-between items-center text-muted-foreground text-sm mt-auto">
                                            <div className="flex gap-4">
                                                <div className="flex items-center gap-1.5">
                                                    <CalendarIcon className="size-4 opacity-70" />
                                                    {formatDateTime(order.created_at)}
                                                </div>
                                                <div className="flex items-center gap-1.5">
                                                    <Package className="size-4 opacity-70" />
                                                    {Array.isArray(order.items) ? order.items.length : 0} {c.metaLabels.items}
                                                </div>
                                            </div>
                                            <ChevronRight className="size-4 text-primary opacity-0 group-hover:opacity-100 group-hover:translate-x-1 transition-all" />
                                        </div>
                                    </CardContent>
                                </Card>
                            </div>
                        );
                    })}
                </div>
            )}

            <OrderDetailsModal
                order={selectedOrder}
                open={!!selectedOrder}
                onOpenChange={(open) => !open && setSelectedOrder(null)}
            />
        </div>
    );
}

function OrdersSkeleton() {
    return (
        <div className="max-w-5xl mx-auto space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div className="space-y-2">
                    <Skeleton className="h-8 w-32" />
                    <Skeleton className="h-4 w-56" />
                </div>
                <div className="flex items-center gap-3">
                    <Skeleton className="h-10 w-36" />
                    <Skeleton className="h-10 w-32" />
                </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[1, 2, 3, 4].map((i) => (
                    <Card key={i} className="overflow-hidden border-muted/60">
                        <CardContent className="p-0 flex flex-col">
                            <div className="p-5 space-y-4">
                                <div className="flex items-start justify-between">
                                    <div className="flex items-center gap-3">
                                        <Skeleton className="size-10 rounded-full shrink-0" />
                                        <div className="space-y-2">
                                            <Skeleton className="h-5 w-36" />
                                            <Skeleton className="h-4 w-28" />
                                        </div>
                                    </div>
                                    <Skeleton className="h-6 w-24 rounded-full" />
                                </div>
                                <Skeleton className="h-16 w-full rounded-lg" />
                            </div>
                            <div className="bg-muted/15 border-t p-4 flex justify-between items-center">
                                <div className="flex gap-4">
                                    <Skeleton className="h-4 w-32" />
                                    <Skeleton className="h-4 w-16" />
                                </div>
                                <Skeleton className="size-4" />
                            </div>
                        </CardContent>
                    </Card>
                ))}
            </div>
        </div>
    );
}

function EmptyState({ orgId, businessId }: { orgId: string; businessId: string }) {
    return (
        <Card className="border-dashed border-2 shadow-sm bg-muted/5">
            <CardContent className="flex flex-col items-center justify-center py-16 text-center space-y-4">
                <div className="bg-primary/10 p-4 rounded-full">
                    <Package className="size-8 text-primary" />
                </div>
                <div className="space-y-2 max-w-sm">
                    <h3 className="text-xl font-semibold">{c.empty.title}</h3>
                    <p className="text-muted-foreground text-sm leading-relaxed">
                        {c.empty.subtitle}
                    </p>
                </div>
                <Button size="lg" className="mt-4" asChild>
                    <Link href={ROUTES.newOrder(orgId, businessId)}>
                        {c.empty.cta}
                    </Link>
                </Button>
            </CardContent>
        </Card>
    );
}
