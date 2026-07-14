import React from 'react';

export type Driver = {
  id: string;
  name: string;
};

export type DashboardOrder = {
  id: string;
  customer_name: string;
  items: any;
  delivery_address?: string;
  assigned_driver_id?: string | null;
  status: string;
  created_at: string;
};

interface OrderCardProps {
  order: DashboardOrder;
  availableDrivers: Driver[];
  onAssignDriver: (orderId: string, driverId: string | null) => void;
}

export default function OrderCard({ order, availableDrivers, onAssignDriver }: OrderCardProps) {
  // Format items nicely
  const renderItems = () => {
    if (!order.items) return <p className="text-gray-500 italic">No items</p>;
    
    try {
      // If it's a string, try parsing it
      let parsedItems = typeof order.items === 'string' ? JSON.parse(order.items) : order.items;
      
      // If it's an array, map over it
      if (Array.isArray(parsedItems)) {
        return (
          <ul className="list-disc pl-4 text-sm text-gray-700">
            {parsedItems.map((item: any, i: number) => (
              <li key={i}>{item.quantity ? `${item.quantity}x ` : ''}{item.name || item.product || JSON.stringify(item)}</li>
            ))}
          </ul>
        );
      }
      
      // Fallback
      return <pre className="text-xs text-gray-600 bg-gray-50 p-2 rounded">{JSON.stringify(parsedItems, null, 2)}</pre>;
    } catch (e) {
      return <p className="text-sm text-gray-700">{String(order.items)}</p>;
    }
  };

  const handleDriverChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    onAssignDriver(order.id, val === '' ? null : val);
  };

  const timeAgo = new Date(order.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="bg-white rounded-lg shadow border border-gray-200 p-4 mb-3 flex flex-col gap-3 hover:shadow-md transition-shadow">
      <div className="flex justify-between items-start">
        <h4 className="font-semibold text-gray-900 truncate" title={order.customer_name || 'Unknown Customer'}>
          {order.customer_name || 'Unknown Customer'}
        </h4>
        <span className="text-xs text-gray-500 whitespace-nowrap ml-2">{timeAgo}</span>
      </div>
      
      <div className="border-t border-b border-gray-100 py-2">
        <h5 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Order</h5>
        {renderItems()}
      </div>
      
      {order.delivery_address && (
        <div>
          <h5 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Address</h5>
          <p className="text-sm text-gray-700 break-words">{order.delivery_address}</p>
        </div>
      )}
      
      <div className="pt-1">
        <h5 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Assign Driver</h5>
        <select
          className="w-full text-sm border-gray-300 rounded-md shadow-sm focus:border-blue-500 focus:ring-blue-500 bg-gray-50 border p-2"
          value={order.assigned_driver_id || ''}
          onChange={handleDriverChange}
        >
          <option value="">-- Unassigned --</option>
          {availableDrivers.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
