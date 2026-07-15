"use client";

import React, { useEffect, useState } from "react";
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
} from "lucide-react";
import {
  getGoogleMapsUrl,
  canTransitionTo,
  getConnectionStatusColor,
} from "./dashboard-helpers";
import { formatDistanceToNow } from "date-fns";

interface DashboardClientProps {
  orgId: string;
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

export default function DashboardClient({ orgId, userEmail }: DashboardClientProps) {
  const supabase = createBrowserClient();
  const queryClient = useQueryClient();

  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<string>("CONNECTING");

  const [processingOrderId, setProcessingOrderId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(interval);
  }, []);

  // Fetch business info for organization
  const { data: businessData } = useQuery({
    queryKey: ["business", orgId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("businesses")
        .select("*")
        .eq("organization_id", orgId)
        .maybeSingle();

      if (error) throw error;
      return data;
    },
  });

  const businessId = businessData?.id ?? null;

  // Fetch orders
  const { data: ordersData, refetch: refetchOrders } = useOrders({ orgId });

  // Fetch drivers
  const { data: driversData, isLoading: driversLoading, refetch: refetchDrivers } = useQuery({
    queryKey: ["drivers", orgId],
    queryFn: async () => {
      const res = await apiClient.get<{ drivers: Driver[] }>(`/api/drivers?orgId=${orgId}`);
      return res.data;
    },
    enabled: !!orgId,
  });

  const drivers = driversData?.drivers || [];
  const updateOrder = useUpdateOrder();

  // Fetch assignment timeline log for selected order
  const { data: assignments = [], refetch: refetchAssignments } = useQuery({
    queryKey: ["assignments", selectedOrderId],
    queryFn: async () => {
      if (!selectedOrderId) return [];
      const { data, error } = await supabase
        .from("assignments")
        .select("*, drivers(name)")
        .eq("order_id", selectedOrderId)
        .order("assigned_at", { ascending: true });

      if (error) throw error;
      return (data || []) as AssignmentRecord[];
    },
    enabled: !!selectedOrderId,
  });

  // Set up Supabase Realtime subscription
  useEffect(() => {
    setConnectionStatus("CONNECTING");

    const channel = supabase
      .channel("realtime-dashboard")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "orders" },
        (payload) => {
          console.log("Realtime order payload:", payload);
          queryClient.invalidateQueries({ queryKey: queryKeys.orders.lists() });
          if (selectedOrderId) {
            queryClient.invalidateQueries({ queryKey: queryKeys.orders.detail(selectedOrderId) });
            refetchAssignments();
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "drivers" },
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
  }, [orgId, queryClient, selectedOrderId, supabase, refetchAssignments]);

  // Filter orders related to active business and board columns
  const activeOrders = (ordersData?.orders || []).filter(
    (order: Order) =>
      order.business_id === businessId &&
      ["pending", "assigned", "in_transit", "delivered"].includes(order.status)
  );

  const getOrdersByStatus = (status: string) => {
    return activeOrders.filter((order: Order) => order.status === status);
  };

  const selectedOrder = activeOrders.find((order: Order) => order.id === selectedOrderId);

  // Reassignment handler
  const handleAssignDriver = async (orderId: string, driverId: string) => {
    try {
      setProcessingOrderId(orderId);
      await updateOrder.mutateAsync({
        id: orderId,
        data: {
          status: "assigned",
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
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-foreground">
            {businessData?.name || "Business Dashboard"}
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Real-time delivery coordination hub · {userEmail}
          </p>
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
            onClick={() => {
              refetchOrders();
              refetchDrivers();
            }}
            className="flex items-center gap-2"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Main Grid Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Kanban Board columns (occupies 3/4 width on desktop) */}
        <div className="xl:col-span-3 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Pending Column */}
          <div className="flex flex-col bg-muted/30 p-3 rounded-xl border h-[calc(100vh-280px)] min-h-[500px]">
            <div className="flex items-center justify-between mb-4 px-2">
              <span className="font-semibold text-foreground text-sm flex items-center gap-2">
                Pending
                <Badge variant="secondary" className="bg-amber-100 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300">
                  {getOrdersByStatus("pending").length}
                </Badge>
              </span>
            </div>
            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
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
              <span className="font-semibold text-foreground text-sm flex items-center gap-2">
                Assigned
                <Badge variant="secondary" className="bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-300">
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
            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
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
              <span className="font-semibold text-foreground text-sm flex items-center gap-2">
                In Transit
                <Badge variant="secondary" className="bg-indigo-100 dark:bg-indigo-900/30 text-indigo-800 dark:text-indigo-300">
                  {getOrdersByStatus("in_transit").length}
                </Badge>
              </span>
            </div>
            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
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
              <span className="font-semibold text-foreground text-sm flex items-center gap-2">
                Delivered
                <Badge variant="secondary" className="bg-emerald-100 dark:bg-emerald-900/30 text-emerald-800 dark:text-emerald-300">
                  {getOrdersByStatus("delivered").length}
                </Badge>
              </span>
            </div>
            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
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
        </div>

        {/* Drivers Sidebar (occupies 1/4 width on desktop) */}
        <div className="xl:col-span-1 bg-card rounded-xl border shadow-sm p-4 flex flex-col h-[calc(100vh-280px)] min-h-[500px]">
          <h2 className="font-bold text-foreground text-lg mb-4 flex items-center gap-2">
            <Truck className="h-5 w-5 text-indigo-500" />
            Active Drivers
          </h2>

          <div className="flex-1 overflow-y-auto space-y-3 pr-1">
            {driversLoading ? (
              <div className="text-center text-sm text-muted-foreground py-8">Loading drivers...</div>
            ) : drivers.length === 0 ? (
              <div className="text-center text-sm text-muted-foreground py-8">No drivers registered.</div>
            ) : (
              drivers.map((driver) => (
                <div
                  key={driver.id}
                  className="flex items-center justify-between p-3 border rounded-lg hover:bg-muted/50 transition duration-150"
                >
                  <div className="flex items-center gap-3">
                    <div className="size-9 rounded-full bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900 flex items-center justify-center font-bold text-indigo-700 dark:text-indigo-300 text-sm">
                      {driver.name.split(" ").map((n: string) => n[0]).join("")}
                    </div>
                    <div>
                      <div className="font-semibold text-foreground text-sm">{driver.name}</div>
                      <div className="text-xs text-muted-foreground">{driver.phone_number}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant="secondary"
                      className={`text-xs ${driver.active_order_count > 0
                        ? "bg-amber-100 text-amber-800 dark:bg-amber-950/30 dark:text-amber-300 font-medium"
                        : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300 font-medium"
                        }`}
                    >
                      {driver.active_order_count} active
                    </Badge>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Details Slide-In Drawer */}
      <Sheet open={!!selectedOrderId} onOpenChange={(open) => !open && setSelectedOrderId(null)}>
        <SheetContent className="sm:max-w-lg overflow-y-auto">
          {selectedOrder && (
            <div className="space-y-6">
              <SheetHeader>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="text-xs font-semibold px-2 py-0.5">
                    Order #{selectedOrder.order_number}
                  </Badge>
                  <Badge
                    className={`capitalize text-xs font-semibold ${selectedOrder.status === "pending"
                      ? "bg-amber-100 text-amber-800 hover:bg-amber-200"
                      : selectedOrder.status === "assigned"
                        ? "bg-blue-100 text-blue-800 hover:bg-blue-200"
                        : selectedOrder.status === "in_transit"
                          ? "bg-indigo-100 text-indigo-800 hover:bg-indigo-200"
                          : "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                      }`}
                  >
                    {selectedOrder.status.replace("_", " ")}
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
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Name:</span>
                    <span className="font-medium text-foreground">{selectedOrder.customer_name}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Phone:</span>
                    <a href={`tel:${selectedOrder.customer_phone}`} className="font-medium text-indigo-600 hover:underline flex items-center gap-1">
                      <Phone className="h-3 w-3" />
                      {selectedOrder.customer_phone}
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
                      <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Pickup Location</div>
                      <div className="text-sm text-foreground">{selectedOrder.pickup_address}</div>
                      {getGoogleMapsUrl(selectedOrder.pickup_address) && (
                        <a
                          href={getGoogleMapsUrl(selectedOrder.pickup_address)}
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
                      <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Dropoff Destination</div>
                      <div className="text-sm text-foreground">{selectedOrder.dropoff_address}</div>
                      {getGoogleMapsUrl(selectedOrder.dropoff_address) && (
                        <a
                          href={getGoogleMapsUrl(selectedOrder.dropoff_address)}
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
                  <div className="bg-muted/50 p-2.5 text-xs font-semibold flex justify-between border-b">
                    <span className="flex-1">Item Name</span>
                    <span className="w-20 text-right">Qty</span>
                  </div>
                  <div className="divide-y">
                    {Array.isArray(selectedOrder.items) &&
                      selectedOrder.items.map((item: OrderItem, idx: number) => (
                        <div key={idx} className="p-2.5 text-sm flex justify-between bg-card">
                          <span className="font-medium text-foreground">{item.name}</span>
                          <span className="w-20 text-right text-muted-foreground">x{item.quantity}</span>
                        </div>
                      ))}
                  </div>
                </div>
              </div>

              {/* Driver & Transition UI */}
              <div className="space-y-3 bg-muted/30 p-4 rounded-xl border">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-foreground">Driver Assignment</span>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" size="sm">
                        {selectedOrder.assigned_driver_id
                          ? drivers.find((d) => d.id === selectedOrder.assigned_driver_id)?.name || "Assigned"
                          : "Unassigned"}
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {drivers.map((driver) => (
                        <DropdownMenuItem
                          key={driver.id}
                          onClick={() => handleAssignDriver(selectedOrder.id, driver.id)}
                        >
                          {driver.name} ({driver.active_order_count} active)
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                <div className="flex gap-2 mt-4 pt-2 border-t">
                  {selectedOrder.status !== "delivered" && (
                    <Button
                      className="flex-1"
                      onClick={() => {
                        const nextStatuses: Partial<Record<OrderStatus, OrderStatus>> = {
                          pending: "assigned",
                          assigned: "in_transit",
                          in_transit: "delivered",
                        };
                        const next = nextStatuses[selectedOrder.status];
                        if (next && next !== "assigned") {
                          handleTransitionStatus(selectedOrder.id, selectedOrder.status, next);
                        }
                      }}
                      disabled={selectedOrder.status === "pending" && !selectedOrder.assigned_driver_id}
                    >
                      {selectedOrder.status === "pending"
                        ? "Confirm Driver Assignment"
                        : selectedOrder.status === "assigned"
                          ? "Mark In Transit"
                          : "Mark Delivered"}
                    </Button>
                  )}
                  {selectedOrder.status !== "delivered" && (
                    <Button variant="outline" className="border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700" onClick={() => handleCancelOrder(selectedOrder.id)}>
                      Cancel Order
                    </Button>
                  )}
                </div>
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

  const statusColors: Record<string, string> = {
    pending: "border-l-amber-500 bg-amber-50/10 hover:bg-amber-50/20 dark:bg-amber-950/5 dark:hover:bg-amber-950/10",
    assigned: "border-l-blue-500 bg-blue-50/10 hover:bg-blue-50/20 dark:bg-blue-950/5 dark:hover:bg-blue-950/10",
    in_transit: "border-l-indigo-500 bg-indigo-50/10 hover:bg-indigo-50/20 dark:bg-indigo-950/5 dark:hover:bg-indigo-950/10",
    delivered: "border-l-emerald-500 bg-emerald-50/10 hover:bg-emerald-50/20 dark:bg-emerald-950/5 dark:hover:bg-emerald-950/10",
  };

  const assignedDriver = drivers.find((d) => d.id === order.assigned_driver_id);

  return (
    <Card
      className={`border-l-4 ${statusColors[order.status] || "border-l-slate-200"
        } shadow-sm hover:shadow-md transition duration-200 cursor-pointer flex flex-col p-4 bg-card text-card-foreground select-none`}
      onClick={onClick}
    >
      <div className="flex items-center justify-between border-b pb-2 mb-2.5">
        <span className="font-extrabold text-sm text-foreground tracking-tight">
          #{order.order_number}
        </span>
        <div className="flex items-center gap-1.5">
          {isStale && (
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
        <div className="text-sm font-semibold text-foreground truncate flex items-center gap-1.5">
          <User className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          {order.customer_name}
        </div>

        {order.dropoff_address && (
          <div className="text-xs text-muted-foreground line-clamp-2 flex items-start gap-1">
            <MapPin className="h-3.5 w-3.5 text-muted-foreground shrink-0 mt-0.5" />
            <span className="truncate">{order.dropoff_address}</span>
          </div>
        )}

        <div className="bg-muted/40 p-2 rounded-md border text-xs text-muted-foreground mt-2">
          <div className="font-semibold text-[10px] text-foreground uppercase tracking-wider mb-1">Items</div>
          <ul className="space-y-0.5">
            {Array.isArray(order.items) &&
              order.items.slice(0, 3).map((item: OrderItem, idx: number) => (
                <li key={idx} className="truncate">
                  • {item.name} <span className="font-semibold text-foreground">x{item.quantity}</span>
                </li>
              ))}
            {Array.isArray(order.items) && order.items.length > 3 && (
              <li className="text-[10px] font-medium text-indigo-500 mt-0.5">
                +{order.items.length - 3} more items
              </li>
            )}
          </ul>
        </div>

        {assignedDriver && (
          <div className="mt-2.5 flex items-center gap-1.5 text-xs font-medium text-foreground bg-slate-50 dark:bg-slate-900 border rounded px-2 py-1">
            <Truck className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
            <span className="truncate">Driver: {assignedDriver.name}</span>
          </div>
        )}
      </div>

      {/* Touch-Friendly Action Buttons */}
      {order.status !== "delivered" && (
        <div
          className="mt-4 pt-2 border-t flex flex-wrap gap-1.5 justify-end"
          onClick={(e) => e.stopPropagation()} // Prevent card click opening sheet
        >
          {order.status === "pending" && (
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
