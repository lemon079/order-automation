'use client';

import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/lib/supabase-client';
import OrderCard, { DashboardOrder, Driver } from '@/components/dashboard/OrderCard';
import RefreshButton from '@/components/dashboard/RefreshButton';

export default function DashboardPage() {
  const [orders, setOrders] = useState<DashboardOrder[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [ordersRes, driversRes] = await Promise.all([
        supabase.from('orders').select('*').order('created_at', { ascending: false }),
        supabase.from('drivers').select('id, name')
      ]);

      if (ordersRes.data) setOrders(ordersRes.data);
      if (driversRes.data) setDrivers(driversRes.data);
    } catch (error) {
      console.error('Error fetching data:', error);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();

    // Set up Realtime subscription
    const channel = supabase
      .channel('public:orders')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            setOrders((prev) => [payload.new as DashboardOrder, ...prev]);
          } else if (payload.eventType === 'UPDATE') {
            setOrders((prev) =>
              prev.map((o) => (o.id === payload.new.id ? (payload.new as DashboardOrder) : o))
            );
          } else if (payload.eventType === 'DELETE') {
            setOrders((prev) => prev.filter((o) => o.id !== payload.old.id));
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchData]);

  const handleAssignDriver = async (orderId: string, driverId: string | null) => {
    // Optimistic update
    const previousOrders = [...orders];
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? { ...o, assigned_driver_id: driverId, status: driverId ? 'assigned' : 'pending' }
          : o
      )
    );

    try {
      const { error } = await supabase
        .from('orders')
        .update({
          assigned_driver_id: driverId,
          status: driverId ? 'assigned' : 'pending',
        })
        .eq('id', orderId);

      if (error) {
        console.error('Update failed:', error);
        setOrders(previousOrders); // Rollback
      }
    } catch (err) {
      console.error('Unexpected error:', err);
      setOrders(previousOrders);
    }
  };

  const pendingOrders = orders.filter((o) => o.status === 'pending');
  const assignedOrders = orders.filter((o) => o.status === 'assigned');
  const deliveredOrders = orders.filter((o) => o.status === 'delivered' || o.status === 'completed');

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-7xl mx-auto flex flex-col gap-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Live Business Dashboard</h1>
            <p className="text-gray-600">Manage incoming orders and driver assignments in real-time.</p>
          </div>
          <RefreshButton onRefresh={fetchData} />
        </div>

        {isLoading && orders.length === 0 ? (
          <div className="flex justify-center items-center py-20">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Pending Column */}
            <div className="bg-gray-100/50 rounded-xl p-4 flex flex-col h-[calc(100vh-180px)]">
              <div className="flex items-center justify-between mb-4 px-1">
                <h2 className="font-bold text-gray-700">Pending</h2>
                <span className="bg-gray-200 text-gray-600 text-xs font-bold px-2 py-1 rounded-full">
                  {pendingOrders.length}
                </span>
              </div>
              <div className="flex-1 overflow-y-auto pr-1">
                {pendingOrders.map((order) => (
                  <OrderCard
                    key={order.id}
                    order={order}
                    availableDrivers={drivers}
                    onAssignDriver={handleAssignDriver}
                  />
                ))}
                {pendingOrders.length === 0 && (
                  <div className="text-center text-gray-400 py-10 border-2 border-dashed border-gray-200 rounded-lg">
                    No pending orders
                  </div>
                )}
              </div>
            </div>

            {/* Assigned Column */}
            <div className="bg-gray-100/50 rounded-xl p-4 flex flex-col h-[calc(100vh-180px)]">
              <div className="flex items-center justify-between mb-4 px-1">
                <h2 className="font-bold text-gray-700">Assigned</h2>
                <span className="bg-blue-100 text-blue-700 text-xs font-bold px-2 py-1 rounded-full">
                  {assignedOrders.length}
                </span>
              </div>
              <div className="flex-1 overflow-y-auto pr-1">
                {assignedOrders.map((order) => (
                  <OrderCard
                    key={order.id}
                    order={order}
                    availableDrivers={drivers}
                    onAssignDriver={handleAssignDriver}
                  />
                ))}
                {assignedOrders.length === 0 && (
                  <div className="text-center text-gray-400 py-10 border-2 border-dashed border-gray-200 rounded-lg">
                    No assigned orders
                  </div>
                )}
              </div>
            </div>

            {/* Delivered Column */}
            <div className="bg-gray-100/50 rounded-xl p-4 flex flex-col h-[calc(100vh-180px)]">
              <div className="flex items-center justify-between mb-4 px-1">
                <h2 className="font-bold text-gray-700">Delivered</h2>
                <span className="bg-green-100 text-green-700 text-xs font-bold px-2 py-1 rounded-full">
                  {deliveredOrders.length}
                </span>
              </div>
              <div className="flex-1 overflow-y-auto pr-1">
                {deliveredOrders.map((order) => (
                  <OrderCard
                    key={order.id}
                    order={order}
                    availableDrivers={drivers}
                    onAssignDriver={handleAssignDriver}
                  />
                ))}
                {deliveredOrders.length === 0 && (
                  <div className="text-center text-gray-400 py-10 border-2 border-dashed border-gray-200 rounded-lg">
                    No delivered orders
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
