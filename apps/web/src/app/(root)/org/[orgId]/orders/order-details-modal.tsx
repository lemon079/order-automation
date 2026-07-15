import React from 'react';
import { format } from 'date-fns';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
    DialogClose,
    Drawer,
    DrawerContent,
    DrawerHeader,
    DrawerTitle,
    DrawerDescription,
    DrawerFooter,
    DrawerClose,
    Button,
    Badge,
    Separator,
} from '@repo/ui';
import { Order } from '@repo/shared';
import { ORDER_STATUS_CONFIG } from '@/lib/constants';
import content from '@/lib/content.json';
import { Package, MapPin, CalendarClock, Phone, DollarSign } from 'lucide-react';
import { cn } from '@repo/ui/lib/utils';
import { useMediaQuery } from '@/hooks/use-media-query';

interface OrderItem {
    quantity?: number | string;
    name?: string;
    description?: string;
    price?: number | string;
    [key: string]: unknown;
}

interface OrderDetailsModalProps {
    order: Order | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

export function OrderDetailsModal({ order, open, onOpenChange }: OrderDetailsModalProps) {
    const isDesktop = useMediaQuery("(min-width: 768px)");

    if (!order) return null;

    if (isDesktop) {
        return (
            <Dialog open={open} onOpenChange={onOpenChange}>
                <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                    <OrderDetailsContent order={order} inDrawer={false} />
                    <DialogFooter>
                        <DialogClose asChild>
                            <Button variant="outline">Close</Button>
                        </DialogClose>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        );
    }

    return (
        <Drawer open={open} onOpenChange={onOpenChange}>
            <DrawerContent className="max-h-[90vh]">
                <div className="overflow-y-auto px-4">
                    <OrderDetailsContent order={order} inDrawer={true} />
                </div>
                <DrawerFooter className="pt-2 pb-6 px-4">
                    <DrawerClose asChild>
                        <Button variant="outline" className="w-full">Close</Button>
                    </DrawerClose>
                </DrawerFooter>
            </DrawerContent>
        </Drawer>
    );
}

function OrderDetailsContent({ order, inDrawer }: { order: Order; inDrawer: boolean }) {
    const c = content.orders;
    const statusConfig = ORDER_STATUS_CONFIG[order.status] ?? {
        label: order.status,
        className: 'bg-gray-100 text-gray-700',
    };

    const HeaderWrapper = inDrawer ? DrawerHeader : DialogHeader;
    const TitleWrapper = inDrawer ? DrawerTitle : DialogTitle;
    const DescWrapper = inDrawer ? DrawerDescription : DialogDescription;

    return (
        <>
            <HeaderWrapper className={cn("px-0", inDrawer ? "text-left" : "")}>
                <div className="flex items-start justify-between pr-6">
                    <div>
                        <TitleWrapper className="text-2xl flex items-center gap-2">
                            {order.customer_name}
                        </TitleWrapper>
                        <DescWrapper className="flex items-center gap-2 mt-1.5">
                            <Phone className="h-4 w-4" />
                            {order.customer_phone}
                        </DescWrapper>
                    </div>
                    <Badge variant="outline" className={cn("px-3 py-1 text-sm font-medium border", statusConfig.className)}>
                        {statusConfig.label}
                    </Badge>
                </div>
            </HeaderWrapper>

            <div className="space-y-6 py-4">
                {/* Timestamp */}
                <div className="flex items-center gap-2 text-sm text-muted-foreground bg-muted/30 p-3 rounded-lg">
                    <CalendarClock className="h-4 w-4 text-primary" />
                    Created on {format(new Date(order.created_at), 'MMMM d, yyyy h:mm a')}
                </div>

                {/* Addresses */}
                <div className="grid md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                        <div className="text-sm font-medium text-muted-foreground flex items-center gap-1.5">
                            <MapPin className="h-4 w-4 text-green-500" />
                            {c.addressLabels.pickup}
                        </div>
                        <div className="bg-muted/15 p-3 rounded-md text-sm border min-h-[60px]">
                            {order.pickup_address || "No pickup address provided"}
                        </div>
                    </div>
                    <div className="space-y-2">
                        <div className="text-sm font-medium text-muted-foreground flex items-center gap-1.5">
                            <MapPin className="h-4 w-4 text-red-500" />
                            {c.addressLabels.dropoff}
                        </div>
                        <div className="bg-muted/15 p-3 rounded-md text-sm border min-h-[60px]">
                            {order.dropoff_address}
                        </div>
                    </div>
                </div>

                <Separator />

                {/* Items */}
                <div className="space-y-3">
                    <h3 className="font-semibold text-lg flex items-center gap-2">
                        <Package className="h-5 w-5 text-primary" />
                        Items
                    </h3>
                    {Array.isArray(order.items) && order.items.length > 0 ? (
                        <div className="bg-muted/10 rounded-lg border overflow-hidden">
                            {(order.items as OrderItem[]).map((item, i) => (
                                <div key={i} className="flex justify-between items-center p-3 border-b last:border-b-0">
                                    <div className="flex items-center gap-3">
                                        <Badge variant="secondary" className="h-6 px-2">
                                            {String(item.quantity ?? 1)}x
                                        </Badge>
                                        <span className="font-medium text-sm">{String(item.name || item.description || "Item")}</span>
                                    </div>
                                    {item.price !== undefined && item.price !== null && (
                                        <span className="text-sm text-muted-foreground">
                                            ${Number(item.price).toFixed(2)}
                                        </span>
                                    )}
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className="text-sm text-muted-foreground p-4 bg-muted/10 rounded-lg border text-center">
                            No items listed.
                        </div>
                    )}
                </div>

                {/* Financials (if applicable) */}
                {(order.total_amount || order.delivery_fee) && (
                    <>
                        <Separator />
                        <div className="space-y-3">
                            <h3 className="font-semibold text-lg flex items-center gap-2">
                                <DollarSign className="h-5 w-5 text-primary" />
                                Financials
                            </h3>
                            <div className="bg-muted/10 rounded-lg border p-4 space-y-2 text-sm">
                                {order.delivery_fee != null && (
                                    <div className="flex justify-between">
                                        <span className="text-muted-foreground">Delivery Fee</span>
                                        <span>${Number(order.delivery_fee).toFixed(2)}</span>
                                    </div>
                                )}
                                {order.total_amount != null && (
                                    <div className="flex justify-between font-medium text-base pt-2 border-t mt-2">
                                        <span>Total</span>
                                        <span>${Number(order.total_amount).toFixed(2)}</span>
                                    </div>
                                )}
                            </div>
                        </div>
                    </>
                )}
            </div>
        </>
    );
}
