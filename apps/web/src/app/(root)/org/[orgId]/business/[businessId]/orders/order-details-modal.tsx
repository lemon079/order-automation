import { format, formatDistanceToNow } from 'date-fns';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    Drawer,
    DrawerContent,
    DrawerHeader,
    DrawerTitle,
    DrawerDescription,
    Badge,
    Separator,
} from '@repo/ui';
import { Order } from '@repo/shared';
import { ORDER_STATUS_CONFIG } from '@/lib/constants';
import { Package, MapPin, CalendarClock, Phone, Wallet, MessageCircle, AlertCircle } from 'lucide-react';
import { formatPKR } from '@/lib/format';
import { cn } from '@repo/ui/lib/utils';
import { useMediaQuery } from '@/hooks/use-media-query';
import { SmartDiv } from '@/components/animations/SmartDiv';
import { motion, AnimatePresence } from 'framer-motion';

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
                <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col p-0 overflow-hidden">
                    <div className="overflow-y-auto px-6 py-6 flex-1">
                        <OrderDetailsContent order={order} inDrawer={false} />
                    </div>
                </DialogContent>
            </Dialog>
        );
    }

    return (
        <Drawer open={open} onOpenChange={onOpenChange}>
            <DrawerContent className="max-h-[90vh] flex flex-col">
                <div className="overflow-y-auto px-4 py-6 flex-1">
                    <OrderDetailsContent order={order} inDrawer={true} />
                </div>
            </DrawerContent>
        </Drawer>
    );
}

function OrderDetailsContent({ order, inDrawer }: { order: Order; inDrawer: boolean }) {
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
                            Order #{order.order_number || order.id?.slice(0, 8)}
                        </TitleWrapper>
                        <DescWrapper className="flex items-center gap-2 mt-1.5">
                            <CalendarClock className="h-4 w-4 text-primary" />
                            Created {formatDistanceToNow(new Date(order.created_at), { addSuffix: true })} ({format(new Date(order.created_at), 'MMM d, h:mm a')})
                        </DescWrapper>
                    </div>
                    {order.status !== 'cancelled' && (
                        <Badge variant="outline" className={cn("px-3 py-1 text-sm font-medium border", statusConfig.className)}>
                            {statusConfig.label}
                        </Badge>
                    )}
                </div>
            </HeaderWrapper>

            <AnimatePresence>
                {order.status === 'cancelled' && (
                    <motion.div 
                        initial={{ opacity: 0, height: 0, scale: 0.95, marginTop: 0 }}
                        animate={{ opacity: 1, height: 'auto', scale: 1, marginTop: 16 }}
                        exit={{ opacity: 0, height: 0, scale: 0.95, marginTop: 0 }}
                        className="flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-red-900 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200 overflow-hidden"
                    >
                        <AlertCircle className="h-5 w-5 text-red-600 dark:text-red-400 shrink-0" />
                        <p className="text-sm font-medium">This order has been cancelled.</p>
                    </motion.div>
                )}
            </AnimatePresence>

            <SmartDiv layout className="grid grid-cols-1 md:grid-cols-3 gap-6 py-4 mt-2">
                {/* Customer */}
                <div className="space-y-3">
                    <h3 className="font-semibold text-lg flex items-center gap-2">
                        Customer
                    </h3>
                    <div className="bg-muted/10 rounded-xl border p-4 space-y-3 text-sm h-full">
                        <div>
                            <div className="text-muted-foreground text-xs font-medium uppercase tracking-wider mb-1">Name</div>
                            <div className="font-medium">{order.customer_name}</div>
                        </div>
                        <Separator />
                        <div>
                            <div className="text-muted-foreground text-xs font-medium uppercase tracking-wider mb-1">Contact</div>
                            <div className="flex items-center justify-between font-medium">
                                <div className="flex items-center gap-2 min-w-0">
                                    <Phone className="h-4 w-4 text-muted-foreground shrink-0" />
                                    <span className="truncate">{order.customer_phone}</span>
                                </div>
                                {order.customer_phone && (
                                    <a
                                        href={`https://wa.me/${order.customer_phone.replace(/\D/g, '')}`}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="text-green-600 hover:text-green-700 transition-colors shrink-0 ml-2"
                                        title="Chat on WhatsApp"
                                    >
                                        <MessageCircle className="h-4 w-4" />
                                    </a>
                                )}
                            </div>
                        </div>
                    </div>
                </div>

                {/* Delivery Address */}
                <div className="space-y-3">
                    <h3 className="font-semibold text-lg flex items-center gap-2">
                        <MapPin className="h-5 w-5 text-primary" />
                        Delivery Address
                    </h3>
                    <div className="bg-muted/15 p-4 rounded-xl border text-sm leading-relaxed h-full">
                        {order.dropoff_address || "No delivery address provided"}
                    </div>
                </div>

                {/* Financials */}
                <div className="space-y-3">
                    <h3 className="font-semibold text-lg flex items-center gap-2">
                        <Wallet className="h-5 w-5 text-primary" />
                        Financials
                    </h3>
                    <div className="bg-muted/10 rounded-xl border p-4 space-y-3 text-sm tabular-nums text-right h-full">
                        {order.delivery_fee != null && (
                            <div className="flex justify-between items-center gap-4">
                                <span className="text-muted-foreground whitespace-nowrap">Delivery Fee</span>
                                <span className="whitespace-nowrap">{formatPKR(order.delivery_fee)}</span>
                            </div>
                        )}
                        {order.total_amount != null && (
                            <div className="flex justify-between items-center font-bold text-lg pt-3 border-t gap-4">
                                <span className="text-foreground whitespace-nowrap">Total</span>
                                <span className="text-primary whitespace-nowrap">{formatPKR(order.total_amount)}</span>
                            </div>
                        )}
                    </div>
                </div>
            </SmartDiv>

            {/* Items (Full Width at Bottom) */}
            <SmartDiv layout className="space-y-3 mt-4 mb-2">
                <h3 className="font-semibold text-lg flex items-center gap-2">
                    <Package className="h-5 w-5 text-primary" />
                    Items
                </h3>
                {Array.isArray(order.items) && order.items.length > 0 ? (
                    <div className="bg-muted/10 rounded-xl border overflow-hidden">
                        {(order.items as OrderItem[]).map((item, i) => (
                            <div key={i} className="flex justify-between items-center p-4 border-b last:border-b-0 gap-4">
                                <div className="flex items-center gap-3 min-w-0 flex-1">
                                    <Badge variant="secondary" className="h-6 px-2 shrink-0">
                                        {String(item.quantity ?? 1)}x
                                    </Badge>
                                    <span className="font-medium text-sm truncate">{String(item.name || item.description || "Item")}</span>
                                </div>
                                {item.price !== undefined && item.price !== null && (
                                    <span className="text-sm text-muted-foreground tabular-nums shrink-0">
                                        {formatPKR(item.price)}
                                    </span>
                                )}
                            </div>
                        ))}
                    </div>
                ) : (
                    <div className="text-sm text-muted-foreground p-6 bg-muted/10 rounded-xl border text-center">
                        No items listed.
                    </div>
                )}
            </SmartDiv>
        </>
    );
}
