"use client";

import React, { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createBrowserClient,
  useOrders,
  useUpdateOrder,
  queryKeys,
  apiClient,
  Order,
  OrderStatus,
  OrderItem,
  getNavigationUrl,
  getNavigationUrlFor,
  getLocationTrust,
  describeLocationSource,
} from "@repo/shared";
import {
  Card,
  Badge,
  Button,
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  Separator,
  LocationTrustBadge,
  toast,
} from "@repo/ui";
import {
  MapPin,
  User,
  Phone,
  Clock,
  RefreshCw,
  Search,
  Truck,
  Calendar,
  Navigation,
  LoaderCircle,
  CreditCard,
} from "lucide-react";
import {
  canTransitionTo,
  getConnectionStatusColor,
} from "./dashboard-helpers";
import { formatDistanceToNow } from "date-fns";
import { getStatusColorClasses } from "@/lib/order-status";
import Link from "next/link";
import { ORDER_STATUS_CONFIG, ROUTES } from "@/lib/constants";
import { formatPKR } from "@/lib/format";
import { getBusiness, getOrderAssignments } from "@/app/actions/dashboard";
import { BusinessLogo } from "@/components/business-logo";

/**
 * Status label + colour for the detail panel. Uses the same config as the
 * /orders list so a status does not render with one colour and wording on the
 * board and another on the list.
 */
/**
 * The single forward step offered by the detail panel for each status. Every
 * non-terminal status needs an entry — `confirmed` and `picked_up` are now
 * reachable on the board, and without a mapping the primary button rendered
 * enabled but did nothing when clicked.
 */
const NEXT_STATUS: Partial<Record<OrderStatus, OrderStatus>> = {
  pending: "assigned",
  confirmed: "assigned",
  assigned: "in_transit",
  picked_up: "delivered",
  in_transit: "delivered",
};

const NEXT_STATUS_LABEL: Partial<Record<OrderStatus, string>> = {
  pending: "Confirm Driver Assignment",
  confirmed: "Confirm Driver Assignment",
  assigned: "Mark In Transit",
  picked_up: "Mark Delivered",
  in_transit: "Mark Delivered",
};

function statusConfig(status: string) {
  return (
    ORDER_STATUS_CONFIG[status] ?? {
      label: status.replace(/_/g, " "),
      className: "bg-gray-100 text-gray-700 border-gray-200",
    }
  );
}

interface DashboardClientProps {
  orgId: string;
  businessId: string;
  userEmail: string;
}

interface Driver {
  id: string;
  name: string;
  phone_number: string;
  active_order_count: number;
}

interface AssignmentRecord {
  id: string;
  assigned_at: string;
  picked_up_at?: string | null;
  delivered_at?: string | null;
  drivers?: { name: string } | null;
}

export default function DashboardClient({ orgId, businessId, userEmail }: DashboardClientProps) {
  const supabase = createBrowserClient();
  const queryClient = useQueryClient();

  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<string>("CONNECTING");

  const [processingOrderId, setProcessingOrderId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [isRefreshing, setIsRefreshing] = useState(false);

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(interval);
  }, []);

  // businessId now comes from the route. It used to be re-derived as "the org's
  // first business", so on /org/X/business/Y/dashboard the board silently showed
  // business X-first's data instead of Y's.
  const { data: businessData } = useQuery({
    queryKey: ["business", orgId, businessId],
    queryFn: () => getBusiness(orgId, businessId),
  });
  const businessName = businessData?.name ?? null;
  const businessLogoUrl = businessData?.logo_url ?? null;

  // Fetch orders
  const { data: ordersData, isLoading: ordersLoading, refetch: refetchOrders } = useOrders({ orgId });

  // Fetch drivers
  const { data: driversData, isLoading: driversLoading, refetch: refetchDrivers } = useQuery({
    queryKey: ["drivers", orgId, businessId],
    queryFn: async () => {
      // Scope to the business in the URL — without it the API falls back to the
      // org's first business, which is the wrong tenant once there are two.
      const res = await apiClient.get<{ drivers: Driver[] }>(
        `/api/drivers?orgId=${orgId}&businessId=${businessId}`
      );
      return res.data;
    },
    enabled: !!orgId && !!businessId,
  });

  const drivers = driversData?.drivers || [];
  const updateOrder = useUpdateOrder();

  // Manual refresh. The refetches often resolve from cache instantly, so we
  // hold the spinner for a short minimum and confirm with a toast — otherwise
  // clicking Refresh feels like nothing happened.
  const handleRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await Promise.all([
        refetchOrders(),
        refetchDrivers(),
        new Promise((resolve) => setTimeout(resolve, 600)),
      ]);
    } catch {
      toast.error("Couldn't refresh. Check your connection.");
    } finally {
      setIsRefreshing(false);
    }
  };

  // Fetch assignment timeline log for selected order
  const { data: assignments = [], refetch: refetchAssignments } = useQuery({
    queryKey: ["assignments", selectedOrderId],
    queryFn: async () => {
      if (!selectedOrderId) return [];
      const data = await getOrderAssignments(selectedOrderId);
      return (data || []) as AssignmentRecord[];
    },
    enabled: !!selectedOrderId,
  });

  // Held in a ref so selecting an order does not tear down and rebuild the
  // Realtime channel — resubscribing drops events that arrive mid-handshake.
  const selectedOrderRef = useRef(selectedOrderId);
  selectedOrderRef.current = selectedOrderId;
  const refetchAssignmentsRef = useRef(refetchAssignments);
  refetchAssignmentsRef.current = refetchAssignments;

  // Set up Supabase Realtime subscription
  useEffect(() => {
    setConnectionStatus("CONNECTING");

    const channel = supabase
      .channel(`realtime-dashboard-${businessId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "orders",
          filter: `business_id=eq.${businessId}`,
        },
        (payload) => {
          console.log("Realtime order payload:", payload);
          queryClient.invalidateQueries({ queryKey: queryKeys.orders.lists() });
          const currentId = selectedOrderRef.current;
          if (currentId) {
            queryClient.invalidateQueries({ queryKey: queryKeys.orders.detail(currentId) });
            refetchAssignmentsRef.current();
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "drivers",
          filter: `business_id=eq.${businessId}`,
        },
        (payload) => {
          console.log("Realtime driver payload:", payload);
          queryClient.invalidateQueries({ queryKey: ["drivers", orgId] });
        }
      )
      .subscribe((status) => {
        console.log("Realtime subscription status:", status);
        setConnectionStatus(status);
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [orgId, businessId, queryClient, supabase]);

  // The board has four columns but the DB allows seven statuses, so every
  // status must map to a column or the order silently disappears from the
  // primary operational screen. `confirmed` and `picked_up` are legal values
  // with no column of their own; they are folded into the column that reflects
  // the same real-world stage.
  //
  // `cancelled` is deliberately not on the board — it is not actionable work —
  // and remains visible on the /orders list, which renders a Cancelled badge.
  const COLUMN_FOR_STATUS: Record<string, string> = {
    pending: "pending",
    confirmed: "pending",
    needs_attention: "pending",
    assigned: "assigned",
    picked_up: "in_transit",
    in_transit: "in_transit",
    delivered: "delivered",
  };

  const activeOrders = (ordersData?.orders || []).filter(
    (order: Order) =>
      order.business_id === businessId && order.status in COLUMN_FOR_STATUS
  );

  const getOrdersByStatus = (column: string) => {
    return activeOrders.filter(
      (order: Order) => COLUMN_FOR_STATUS[order.status] === column
    );
  };

  const selectedOrder = activeOrders.find((order: Order) => order.id === selectedOrderId);

  const isTerminal =
    selectedOrder?.status === "delivered" || selectedOrder?.status === "cancelled";
  const nextStatus = selectedOrder ? NEXT_STATUS[selectedOrder.status] : undefined;

  // Reassignment handler
  const handleAssignDriver = async (orderId: string, driverId: string) => {
    try {
      setProcessingOrderId(orderId);
      const order = activeOrders.find((o: Order) => o.id === orderId);
      const newStatus = order && (order.status === "in_transit" || order.status === "delivered")
        ? order.status
        : "assigned";

      await updateOrder.mutateAsync({
        id: orderId,
        data: {
          status: newStatus,
          assigned_driver_id: driverId,
        },
      });
      if (selectedOrderId === orderId) {
        refetchAssignments();
      }
    } catch (err) {
      console.error("Failed to assign driver:", err);
    } finally {
      setProcessingOrderId(null);
    }
  };

  // Status transition handler
  const handleTransitionStatus = async (
    orderId: string,
    currentStatus: OrderStatus,
    nextStatus: OrderStatus,
  ) => {
    if (!canTransitionTo(currentStatus, nextStatus)) return;
    try {
      setProcessingOrderId(orderId);
      await updateOrder.mutateAsync({
        id: orderId,
        data: {
          status: nextStatus,
        },
      });
      if (selectedOrderId === orderId) {
        refetchAssignments();
      }
    } catch (err) {
      console.error("Failed to update status:", err);
    } finally {
      setProcessingOrderId(null);
    }
  };

  // Cancel order handler
  const handleCancelOrder = async (orderId: string) => {
    try {
      setProcessingOrderId(orderId);
      await updateOrder.mutateAsync({
        id: orderId,
        data: {
          status: "cancelled",
        },
      });
      if (selectedOrderId === orderId) {
        setSelectedOrderId(null);
      }
    } catch (err) {
      console.error("Failed to cancel order:", err);
    } finally {
      setProcessingOrderId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Panel */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-card p-6 rounded-xl border shadow-sm">
        <div className="flex items-center gap-4">
          <BusinessLogo
            name={businessName || "Business"}
            logoUrl={businessLogoUrl}
            className="size-12"
            textClassName="text-base"
          />
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-foreground">
              {businessName || "Business Dashboard"}
            </h1>
            <p className="text-muted-foreground mt-1 text-sm">
              Real-time delivery coordination hub
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-muted border text-xs font-medium">
            <span
              className={`size-2.5 rounded-full ${getConnectionStatusColor(
                connectionStatus
              )}`}
            />
            <span className="text-muted-foreground capitalize">
              {connectionStatus === "SUBSCRIBED" ? "Live Connected" : "Reconnecting..."}
            </span>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="flex items-center gap-2"
          >
            <RefreshCw className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Orders keep arriving whether or not anyone can deliver them, and the
          customer has already been told the order is confirmed — so make the
          cause visible rather than leaving a row of dead Assign buttons. */}
      {!driversLoading && drivers.length === 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 dark:border-amber-800 dark:bg-amber-950/40">
          <div className="flex items-start gap-2 text-sm text-amber-900 dark:text-amber-200">
            <Truck className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <strong className="font-semibold">No drivers yet.</strong> Orders will keep
              arriving and stay in Pending, but none can be dispatched until you add a driver.
            </span>
          </div>
          {businessId && (
            <Button asChild size="sm" className="shrink-0">
              <Link href={ROUTES.drivers(orgId, businessId)}>Add a driver</Link>
            </Button>
          )}
        </div>
      )}

      {/* Main Grid Layout */}
      <div className="grid grid-cols-1 gap-6">
        {/* Kanban Board columns (occupies full width) */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {ordersLoading ? (
            <div className="col-span-1 md:col-span-2 lg:col-span-4 flex items-center justify-center h-[calc(100vh-280px)] min-h-[500px] border rounded-xl bg-muted/10">
              <div className="flex flex-col items-center gap-3 text-muted-foreground">
                <LoaderCircle className="h-8 w-8 animate-spin" />
                <p>Loading orders...</p>
              </div>
            </div>
          ) : (
            <>
              {/* Pending Column */}
              <div className="flex flex-col bg-muted/30 p-3 rounded-xl border h-[calc(100vh-280px)] min-h-[500px]">
                <div className="flex items-center justify-between mb-4 px-2">
                  <span className="font-semibold text-muted-foreground text-xs uppercase tracking-wider flex items-center gap-2">
                    Pending
                  </span>
                  <span className="flex items-center gap-2">
                    <Badge variant="secondary" className={COLUMN_ACCENT["pending"]}>
                      {getOrdersByStatus("pending").length}
                    </Badge>
                  </span>
                </div>
                <div
                  className="flex-1 overflow-y-auto space-y-3 pr-1 kanban-scroll"
                  style={{ ["--kanban-sb" as string]: "#f59e0b" }}
                >
                  {getOrdersByStatus("pending").map((order) => (
                    <OrderCard
                      key={order.id}
                      order={order}
                      drivers={drivers}
                      now={now}
                      isProcessing={processingOrderId === order.id}
                      onClick={() => setSelectedOrderId(order.id)}
                      onAssignDriver={(driverId) => handleAssignDriver(order.id, driverId)}
                      onCancel={() => handleCancelOrder(order.id)}
                    />
                  ))}
                </div>
              </div>

              {/* Assigned Column */}
              <div className="flex flex-col bg-muted/30 p-3 rounded-xl border h-[calc(100vh-280px)] min-h-[500px]">
                <div className="flex items-center justify-between mb-4 px-2">
                  <span className="font-semibold text-muted-foreground text-xs uppercase tracking-wider flex items-center gap-2">
                    Assigned
                  </span>
                  <span className="flex items-center gap-2">
                    <Badge variant="secondary" className={COLUMN_ACCENT["assigned"]}>
                      {getOrdersByStatus("assigned").length}
                    </Badge>
                    {(() => {
                      const staleCount = getOrdersByStatus("assigned").filter(
                        (o: Order) => now - new Date(o.created_at).getTime() > 15 * 60 * 1000
                      ).length;
                      return staleCount > 0 ? (
                        <Badge className="bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300 text-[10px] animate-pulse">
                          {staleCount} stale
                        </Badge>
                      ) : null;
                    })()}
                  </span>
                </div>
                <div
                  className="flex-1 overflow-y-auto space-y-3 pr-1 kanban-scroll"
                  style={{ ["--kanban-sb" as string]: "#3b82f6" }}
                >
                  {getOrdersByStatus("assigned").map((order) => (
                    <OrderCard
                      key={order.id}
                      order={order}
                      drivers={drivers}
                      now={now}
                      isProcessing={processingOrderId === order.id}
                      onClick={() => setSelectedOrderId(order.id)}
                      onAssignDriver={(driverId) => handleAssignDriver(order.id, driverId)}
                      onNextStatus={() => handleTransitionStatus(order.id, "assigned", "in_transit")}
                      onCancel={() => handleCancelOrder(order.id)}
                    />
                  ))}
                </div>
              </div>

              {/* In Transit Column */}
              <div className="flex flex-col bg-muted/30 p-3 rounded-xl border h-[calc(100vh-280px)] min-h-[500px]">
                <div className="flex items-center justify-between mb-4 px-2">
                  <span className="font-semibold text-muted-foreground text-xs uppercase tracking-wider flex items-center gap-2">
                    In Transit
                  </span>
                  <span className="flex items-center gap-2">
                    <Badge variant="secondary" className={COLUMN_ACCENT["in_transit"]}>
                      {getOrdersByStatus("in_transit").length}
                    </Badge>
                  </span>
                </div>
                <div
                  className="flex-1 overflow-y-auto space-y-3 pr-1 kanban-scroll"
                  style={{ ["--kanban-sb" as string]: "#a855f7" }}
                >
                  {getOrdersByStatus("in_transit").map((order) => (
                    <OrderCard
                      key={order.id}
                      order={order}
                      drivers={drivers}
                      now={now}
                      isProcessing={processingOrderId === order.id}
                      onClick={() => setSelectedOrderId(order.id)}
                      onAssignDriver={(driverId) => handleAssignDriver(order.id, driverId)}
                      onNextStatus={() => handleTransitionStatus(order.id, "in_transit", "delivered")}
                      onCancel={() => handleCancelOrder(order.id)}
                    />
                  ))}
                </div>
              </div>

              {/* Delivered Column */}
              <div className="flex flex-col bg-muted/30 p-3 rounded-xl border h-[calc(100vh-280px)] min-h-[500px]">
                <div className="flex items-center justify-between mb-4 px-2">
                  <span className="font-semibold text-muted-foreground text-xs uppercase tracking-wider flex items-center gap-2">
                    Delivered
                  </span>
                  <span className="flex items-center gap-2">
                    <Badge variant="secondary" className={COLUMN_ACCENT["delivered"]}>
                      {getOrdersByStatus("delivered").length}
                    </Badge>
                  </span>
                </div>
                <div
                  className="flex-1 overflow-y-auto space-y-3 pr-1 kanban-scroll"
                  style={{ ["--kanban-sb" as string]: "#10b981" }}
                >
                  {getOrdersByStatus("delivered").map((order) => (
                    <OrderCard
                      key={order.id}
                      order={order}
                      drivers={drivers}
                      now={now}
                      isProcessing={processingOrderId === order.id}
                      onClick={() => setSelectedOrderId(order.id)}
                    />
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

      </div>


      {/* Details Slide-In Drawer */}
      <Sheet open={!!selectedOrderId} onOpenChange={(open) => !open && setSelectedOrderId(null)}>
        <SheetContent className="sm:max-w-lg overflow-y-auto">
          {selectedOrder && (
            // SheetContent has no horizontal padding of its own, so the body
            // must supply it — otherwise every section sits flush against the
            // panel edges while the header (which has p-4) is inset.
            <div className="space-y-6 px-5 pb-6">
              <SheetHeader className="px-0 pt-4 pb-0">
                {/* pr-10 keeps the badges clear of the absolutely-positioned close button */}
                <div className="flex flex-wrap items-center gap-2 pr-10">
                  <Badge variant="outline" className="text-xs font-semibold px-2 py-0.5">
                    Order #{selectedOrder.order_number}
                  </Badge>
                  <Badge
                    className={`text-xs font-semibold ${statusConfig(selectedOrder.status).className}`}
                  >
                    {statusConfig(selectedOrder.status).label}
                  </Badge>
                </div>
                <SheetTitle className="text-2xl font-bold tracking-tight text-foreground mt-2">
                  Order Details
                </SheetTitle>
                <SheetDescription className="text-sm">
                  Created {formatDistanceToNow(new Date(selectedOrder.created_at), { addSuffix: true })}
                </SheetDescription>
              </SheetHeader>

              <Separator />

              {/* Customer details */}
              <div className="space-y-3">
                <h3 className="font-bold text-foreground text-sm flex items-center gap-2">
                  <User className="h-4 w-4 text-indigo-500" />
                  Customer Information
                </h3>
                <div className="p-3 bg-muted/40 rounded-lg border space-y-2">
                  <div className="flex items-center justify-between gap-4 text-sm">
                    <span className="text-muted-foreground shrink-0">Name</span>
                    <span className="font-medium text-foreground text-right truncate">
                      {selectedOrder.customer_name}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4 text-sm">
                    <span className="text-muted-foreground shrink-0">Phone</span>
                    <a
                      href={`tel:${selectedOrder.customer_phone}`}
                      className="font-medium text-indigo-600 hover:underline inline-flex items-center gap-1.5 min-w-0"
                    >
                      <Phone className="h-3 w-3 shrink-0" />
                      <span className="truncate">{selectedOrder.customer_phone}</span>
                    </a>
                  </div>
                </div>
              </div>

              {/* Delivery info */}
              <div className="space-y-3">
                <h3 className="font-bold text-foreground text-sm flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-indigo-500" />
                  Delivery Addresses
                </h3>
                <div className="p-3 bg-muted/40 rounded-lg border space-y-4">
                  {selectedOrder.pickup_address && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Pickup Location</div>
                        <LocationTrustBadge
                          trust={getLocationTrust({
                            source: selectedOrder.pickup_source,
                            precision: selectedOrder.pickup_precision,
                            lat: selectedOrder.pickup_lat,
                            lng: selectedOrder.pickup_lng,
                          })}
                          label={describeLocationSource(selectedOrder.pickup_source)}
                        />
                      </div>
                      <div className="text-sm text-foreground">{selectedOrder.pickup_address}</div>
                      {getNavigationUrlFor({
                        lat: selectedOrder.pickup_lat,
                        lng: selectedOrder.pickup_lng,
                        address: selectedOrder.pickup_address,
                      }) && (
                          <a
                            href={getNavigationUrlFor({
                              lat: selectedOrder.pickup_lat,
                              lng: selectedOrder.pickup_lng,
                              address: selectedOrder.pickup_address,
                            })}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-indigo-600 hover:underline mt-1 font-medium"
                          >
                            <Navigation className="h-3 w-3" /> Open in Google Maps
                          </a>
                        )}
                    </div>
                  )}

                  {selectedOrder.dropoff_address && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Dropoff Destination</div>
                        <LocationTrustBadge
                          trust={getLocationTrust({
                            source: selectedOrder.dropoff_source,
                            precision: selectedOrder.dropoff_precision,
                            lat: selectedOrder.dropoff_lat,
                            lng: selectedOrder.dropoff_lng,
                          })}
                          label={describeLocationSource(selectedOrder.dropoff_source)}
                        />
                      </div>
                      <div className="text-sm text-foreground">{selectedOrder.dropoff_address}</div>
                      {getNavigationUrl(selectedOrder) && (
                        <a
                          href={getNavigationUrl(selectedOrder)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-indigo-600 hover:underline mt-1 font-medium"
                        >
                          <Navigation className="h-3 w-3" /> Open in Google Maps
                        </a>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Items List */}
              <div className="space-y-3">
                <h3 className="font-bold text-foreground text-sm flex items-center gap-2">
                  <Search className="h-4 w-4 text-indigo-500" />
                  Order Items
                </h3>
                <div className="border rounded-lg overflow-hidden">
                  {/* Header and rows share identical column widths so they line
                      up; previously the header used flex-1 and the rows did not. */}
                  <div className="bg-muted/50 px-3 py-2 text-xs font-semibold flex items-center gap-3 border-b text-muted-foreground">
                    <span className="flex-1 min-w-0">Item</span>
                    <span className="w-12 text-right shrink-0">Qty</span>
                    <span className="w-24 text-right shrink-0">Amount</span>
                  </div>
                  <div className="divide-y">
                    {Array.isArray(selectedOrder.items) &&
                      selectedOrder.items.map((item: OrderItem, idx: number) => (
                        <div key={idx} className="px-3 py-2 text-sm flex items-center gap-3 bg-card">
                          <span className="flex-1 min-w-0 font-medium text-foreground truncate">
                            {item.name}
                          </span>
                          <span className="w-12 text-right shrink-0 text-muted-foreground tabular-nums">
                            ×{item.quantity}
                          </span>
                          <span className="w-24 text-right shrink-0 font-medium text-foreground tabular-nums">
                            {formatPKR(Number(item.price ?? 0) * Number(item.quantity ?? 0))}
                          </span>
                        </div>
                      ))}
                  </div>
                  <div className="px-3 py-2.5 flex items-center gap-3 border-t bg-muted/30 text-sm">
                    <span className="flex-1 min-w-0 font-semibold text-foreground">Total</span>
                    <span className="w-24 text-right shrink-0 font-bold text-foreground tabular-nums">
                      {formatPKR(selectedOrder.total_amount)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Payment — recorded on the order and read out by the driver,
                  but previously not surfaced anywhere on this panel. */}
              <div className="space-y-3">
                <h3 className="font-bold text-foreground text-sm flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-indigo-500" />
                  Payment
                </h3>
                <div className="p-3 bg-muted/40 rounded-lg border space-y-2">
                  <div className="flex items-center justify-between gap-4 text-sm">
                    <span className="text-muted-foreground shrink-0">Method</span>
                    <span className="font-medium text-foreground">
                      {selectedOrder.payment_method === "jazzcash"
                        ? "JazzCash"
                        : "Cash on Delivery"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4 text-sm">
                    <span className="text-muted-foreground shrink-0">Status</span>
                    <Badge
                      variant="outline"
                      className={
                        selectedOrder.payment_status === "paid"
                          ? "bg-green-500/15 text-green-700 border-green-200"
                          : "bg-yellow-500/15 text-yellow-700 border-yellow-200"
                      }
                    >
                      {selectedOrder.payment_status === "paid" ? "Paid" : "Unpaid"}
                    </Badge>
                  </div>
                </div>
              </div>

              {/* Driver & Transition UI */}
              <div className="space-y-4 bg-muted/30 p-4 rounded-xl border">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-foreground">Driver Assignment</span>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" size="sm" disabled={selectedOrder.status === "delivered" || selectedOrder.status === "cancelled"}>
                        {selectedOrder.assigned_driver_id
                          ? drivers.find((d) => d.id === selectedOrder.assigned_driver_id)?.name || "Assigned"
                          : "Unassigned"}
                      </Button>
                    </DropdownMenuTrigger>
                    {!isTerminal && (
                      <DropdownMenuContent align="end">
                        {drivers.length === 0 ? (
                          businessId ? (
                            <DropdownMenuItem asChild>
                              <Link href={ROUTES.drivers(orgId, businessId)}>
                                No drivers yet — add one
                              </Link>
                            </DropdownMenuItem>
                          ) : (
                            <DropdownMenuItem disabled>No drivers yet</DropdownMenuItem>
                          )
                        ) : (
                          drivers.map((driver) => (
                            <DropdownMenuItem
                              key={driver.id}
                              onClick={() => handleAssignDriver(selectedOrder.id, driver.id)}
                            >
                              {driver.name} ({driver.active_order_count} active)
                            </DropdownMenuItem>
                          ))
                        )}
                      </DropdownMenuContent>
                    )}
                  </DropdownMenu>
                </div>

                {!isTerminal && (
                  <div className="flex flex-col sm:flex-row gap-2 pt-3 border-t">
                    {nextStatus && (
                      <Button
                        className="flex-1"
                        onClick={() =>
                          handleTransitionStatus(
                            selectedOrder.id,
                            selectedOrder.status,
                            nextStatus
                          )
                        }
                        disabled={
                          selectedOrder.status === "pending" &&
                          !selectedOrder.assigned_driver_id
                        }
                      >
                        {NEXT_STATUS_LABEL[selectedOrder.status] ?? "Advance Order"}
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      className="sm:flex-none border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700"
                      onClick={() => handleCancelOrder(selectedOrder.id)}
                    >
                      Cancel Order
                    </Button>
                  </div>
                )}
              </div>

              {/* Status history timeline */}
              <div className="space-y-4">
                <h3 className="font-bold text-foreground text-sm flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-indigo-500" />
                  Timeline Log
                </h3>
                <div className="relative border-l pl-4 ml-2 space-y-4">
                  {/* Created event */}
                  <div className="relative">
                    <div className="absolute -left-[21px] mt-1.5 size-2.5 rounded-full bg-slate-300 border border-card" />
                    <div className="text-xs font-semibold text-foreground">Order Received</div>
                    <div className="text-[10px] text-muted-foreground">
                      {new Date(selectedOrder.created_at).toLocaleString()}
                    </div>
                  </div>

                  {/* Assignment events */}
                  {assignments.map((asg) => (
                    <div key={asg.id} className="relative space-y-3">
                      <div className="relative">
                        <div className="absolute -left-[21px] mt-1.5 size-2.5 rounded-full bg-indigo-500 border border-card" />
                        <div className="text-xs font-semibold text-foreground">
                          Assigned to {asg.drivers?.name || "Driver"}
                        </div>
                        <div className="text-[10px] text-muted-foreground">
                          {new Date(asg.assigned_at).toLocaleString()}
                        </div>
                      </div>

                      {asg.picked_up_at && (
                        <div className="relative">
                          <div className="absolute -left-[21px] mt-1.5 size-2.5 rounded-full bg-indigo-600 border border-card" />
                          <div className="text-xs font-semibold text-foreground">Driver Picked Up</div>
                          <div className="text-[10px] text-muted-foreground">
                            {new Date(asg.picked_up_at).toLocaleString()}
                          </div>
                        </div>
                      )}

                      {asg.delivered_at && (
                        <div className="relative">
                          <div className="absolute -left-[21px] mt-1.5 size-2.5 rounded-full bg-emerald-500 border border-card" />
                          <div className="text-xs font-semibold text-foreground">Delivered successfully</div>
                          <div className="text-[10px] text-muted-foreground">
                            {new Date(asg.delivered_at).toLocaleString()}
                          </div>
                        </div>
                      )}
                    </div>
                  ))}

                  {/* Complete status if delivered and not captured by assignment delivered_at */}
                  {selectedOrder.status === "delivered" && assignments.length === 0 && (
                    <div className="relative">
                      <div className="absolute -left-[21px] mt-1.5 size-2.5 rounded-full bg-emerald-500 border border-card" />
                      <div className="text-xs font-semibold text-foreground">Order Delivered</div>
                      <div className="text-[10px] text-muted-foreground">
                        {new Date(selectedOrder.updated_at).toLocaleString()}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

/**
 * Board-only column accents. Deliberately NOT `getStatusColorClasses` — that
 * helper is shared with the /orders list (where `assigned` and `in_transit`
 * both render purple), and the board needs one distinct colour per column so
 * the four headers read apart at a glance. Cards carry no status badge; the
 * column itself communicates status.
 */
const COLUMN_ACCENT: Record<string, string> = {
  pending: "bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300",
  assigned: "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300",
  in_transit: "bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300",
  delivered: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300",
};

/** "Ali Raza" → "Ali R." — keeps the driver chip to one line on a narrow card. */
function shortDriverName(name: string | null | undefined): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "Driver";
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0]}.`;
}

/* Sub-component: OrderCard */
interface OrderCardProps {
  order: Order;
  drivers?: Driver[];
  now: number;
  isProcessing?: boolean;
  onClick: () => void;
  onAssignDriver?: (driverId: string) => void;
  onNextStatus?: () => void;
  onCancel?: () => void;
}

function OrderCard({
  order,
  drivers = [],
  now,
  isProcessing = false,
  onClick,
  onAssignDriver,
  onNextStatus,
  onCancel,
}: OrderCardProps) {
  const STALE_THRESHOLD_MS = 15 * 60 * 1000; // 15 minutes

  const getElapsedTime = (dateString: string) => {
    return formatDistanceToNow(new Date(dateString), { addSuffix: false });
  };

  const isStale = order.status === 'assigned' &&
    now - new Date(order.created_at).getTime() > STALE_THRESHOLD_MS;

  const assignedDriver = drivers.find((d) => d.id === order.assigned_driver_id);

  const itemsSummary = Array.isArray(order.items)
    ? order.items
        .slice(0, 2)
        .map((item: OrderItem) => `${item.quantity}x ${item.name}`)
        .join(", ") +
      (order.items.length > 2 ? ` +${order.items.length - 2}` : "")
    : "";

  // Use the left border for a subtle pop, but apply the background classes as requested
  const statusClasses = getStatusColorClasses(order.status);
  let borderClass = "border-l-slate-200";
  if (order.status === "pending") borderClass = "border-l-amber-500";
  else if (order.status === "assigned") borderClass = "border-l-blue-500";
  else if (order.status === "in_transit") borderClass = "border-l-purple-500";
  else if (order.status === "delivered") borderClass = "border-l-emerald-500";

  return (
    <Card
      className={`border-l-4 ${borderClass} ${statusClasses} shadow-sm hover:shadow-md transition duration-200 cursor-pointer flex flex-col p-4 select-none`}
      onClick={onClick}
    >
      <div className="flex items-center justify-between border-b pb-2 mb-2.5">
        <span className="font-extrabold text-sm text-foreground tracking-tight">
          #{order.order_number}
        </span>
        <div className="flex items-center gap-1.5">
          {order.status === 'needs_attention' && (
            <Badge className="bg-orange-100 text-orange-900 dark:bg-orange-950/60 dark:text-orange-200 text-[10px] font-bold px-1.5 py-0.5 animate-pulse">
              {order.escalation_reason === 'prescription_review'
                ? '💊 Prescription Review'
                : order.escalation_reason === 'no_active_drivers'
                  ? '🚨 No Active Drivers'
                  : '🚨 All Drivers Declined'}
            </Badge>
          )}
          {isStale && order.status !== 'needs_attention' && (
            <Badge className="bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300 text-[10px] font-semibold px-1.5 py-0.5 animate-pulse">
              ⚠ Needs attention
            </Badge>
          )}
          <span className="text-[10px] text-muted-foreground font-medium flex items-center gap-1">
            <Clock className="h-3 w-3" />
            {getElapsedTime(order.created_at)}
          </span>
        </div>
      </div>

      <div className="space-y-1.5 flex-1">
        {/* Customer name stays on the card: tests/web-admin.spec.ts locates a
            board card with `.border-l-amber-500:has-text("<customer>")`. */}
        <div className="text-sm font-semibold text-foreground truncate flex items-center gap-1.5">
          <User className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          {order.customer_name}
        </div>

        {/* Items summary — drop-off, on one muted line. */}
        <p className="text-xs text-muted-foreground line-clamp-2">
          {itemsSummary && <span className="font-medium text-foreground">{itemsSummary}</span>}
          {itemsSummary && order.dropoff_address ? " — " : ""}
          {order.dropoff_address}
        </p>

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <Badge
              variant="secondary"
              className={`text-[10px] font-semibold px-1.5 py-0.5 ${
                order.payment_method === "jazzcash"
                  ? "bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300"
                  : "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
              }`}
            >
              {order.payment_method === "jazzcash" ? "JazzCash" : "COD"}
            </Badge>
            <LocationTrustBadge
              showLabel={false}
              className="shrink-0"
              trust={getLocationTrust({
                source: order.dropoff_source,
                precision: order.dropoff_precision,
                lat: order.dropoff_lat,
                lng: order.dropoff_lng,
              })}
              label={describeLocationSource(order.dropoff_source)}
            />
          </div>

          {assignedDriver ? (
            <span className="flex min-w-0 items-center gap-1 text-xs font-medium text-foreground">
              <Truck className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate">{shortDriverName(assignedDriver.name)}</span>
            </span>
          ) : (
            <span className="text-xs font-medium text-muted-foreground">Unassigned</span>
          )}
        </div>
      </div>

      {/* Touch-Friendly Action Buttons */}
      {order.status !== "delivered" && (
        <div
          className="mt-4 pt-2 border-t flex flex-wrap gap-1.5 justify-end"
          onClick={(e) => e.stopPropagation()} // Prevent card click opening sheet
        >
          {order.status === "pending" && (
            drivers.length === 0 ? (
              // Opening a dropdown onto an empty list tells the user nothing.
              // Say why the action is unavailable instead.
              <Button
                size="sm"
                disabled
                className="w-full font-semibold"
                title="This business has no drivers yet"
              >
                No drivers to assign
              </Button>
            ) : (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" disabled={isProcessing} className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-semibold">
                    {isProcessing ? "Processing..." : "Assign Driver"}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="max-h-[220px] overflow-y-auto">
                  {drivers.map((driver) => (
                    <DropdownMenuItem
                      key={driver.id}
                      onClick={() => onAssignDriver?.(driver.id)}
                    >
                      {driver.name} ({driver.active_order_count} active)
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )
          )}

          {order.status === "assigned" && onNextStatus && (
            <Button size="sm" onClick={onNextStatus} disabled={isProcessing} className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-semibold">
              {isProcessing ? "Processing..." : "Mark In Transit"}
            </Button>
          )}

          {order.status === "in_transit" && onNextStatus && (
            <Button size="sm" onClick={onNextStatus} disabled={isProcessing} className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center justify-center gap-1">
              {isProcessing ? "Processing..." : "Mark Delivered"}
            </Button>
          )}

          {onCancel && (
            <Button
              variant="ghost"
              size="sm"
              disabled={isProcessing}
              className="text-red-500 hover:bg-red-50 dark:hover:bg-red-950/20 hover:text-red-600 mt-1 font-semibold"
              onClick={onCancel}
            >
              Cancel
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}
