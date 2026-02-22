'use client';

import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@repo/ui';
import { Badge } from '@repo/ui';
import { Button } from '@repo/ui';
import { Users, Mail, Phone, MapPin, Package } from 'lucide-react';
import { CUSTOMER_STATUS_CONFIG } from '@/lib/constants';
import content from '@/lib/content.json';

const c = content.customers;

// Mock Customers Data
const mockCustomers = [
    { id: 'CUST-001', name: 'Acme Corporation', email: 'contact@acme.com', phone: '+1 555-1001', address: '123 Business Ave, New York, NY 10001', totalOrders: 15, totalSpent: 12450.00, status: 'active' },
    { id: 'CUST-002', name: 'TechStart Inc', email: 'ops@techstart.com', phone: '+1 555-1002', address: '456 Innovation Dr, San Francisco, CA 94102', totalOrders: 8, totalSpent: 6780.50, status: 'active' },
    { id: 'CUST-003', name: 'Global Logistics', email: 'info@globallogist.com', phone: '+1 555-1003', address: '789 Commerce Blvd, Chicago, IL 60601', totalOrders: 23, totalSpent: 34200.00, status: 'active' },
    { id: 'CUST-004', name: 'RetailMax Store', email: 'orders@retailmax.com', phone: '+1 555-1004', address: '321 Retail Park, Houston, TX 77001', totalOrders: 5, totalSpent: 2350.75, status: 'inactive' },
];

export default function CustomersPage() {
    const totalCustomers = mockCustomers.length;
    const activeCustomers = mockCustomers.filter(c => c.status === 'active').length;
    const totalOrders = mockCustomers.reduce((sum, c) => sum + c.totalOrders, 0);
    const totalRevenue = mockCustomers.reduce((sum, c) => sum + c.totalSpent, 0);

    return (
        <div className="space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                    <h1 className="text-3xl font-bold">{c.title}</h1>
                    <p className="text-muted-foreground">{c.subtitle}</p>
                </div>
                <Button>{c.addCustomerLabel}</Button>
            </div>

            {/* Stats */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                    { label: c.stats.total, value: totalCustomers, icon: Users },
                    { label: c.stats.active, value: activeCustomers, icon: Users },
                    { label: c.stats.orders, value: totalOrders, icon: Package },
                    { label: c.stats.revenue, value: `$${totalRevenue.toLocaleString()}`, icon: Package },
                ].map(({ label, value, icon: Icon }) => (
                    <Card key={label}>
                        <CardContent className="p-4">
                            <div className="flex items-center gap-3">
                                <Icon className="h-5 w-5 text-muted-foreground" />
                                <div>
                                    <p className="text-2xl font-bold">{value}</p>
                                    <p className="text-xs text-muted-foreground">{label}</p>
                                </div>
                            </div>
                        </CardContent>
                    </Card>
                ))}
            </div>

            {/* Customers List */}
            <Card>
                <CardHeader>
                    <CardTitle>{c.list.title}</CardTitle>
                    <CardDescription>{c.list.description}</CardDescription>
                </CardHeader>
                <CardContent>
                    <div className="space-y-4">
                        {mockCustomers.map((customer) => (
                            <div key={customer.id} className="flex items-center justify-between p-4 border rounded-lg hover:bg-muted/50 transition">
                                <div className="flex items-center gap-4">
                                    <div className="h-12 w-12 rounded-full bg-muted flex items-center justify-center font-semibold text-lg">
                                        {customer.name.split(' ').map(n => n[0]).join('').slice(0, 2)}
                                    </div>
                                    <div>
                                        <div className="font-semibold">{customer.name}</div>
                                        <div className="text-sm text-muted-foreground flex items-center gap-1">
                                            <Mail className="h-3 w-3" />{customer.email}
                                        </div>
                                        <div className="text-sm text-muted-foreground flex items-center gap-1">
                                            <Phone className="h-3 w-3" />{customer.phone}
                                        </div>
                                    </div>
                                </div>
                                <div className="flex items-center gap-6">
                                    <div className="text-center hidden md:block">
                                        <div className="text-sm text-muted-foreground flex items-center gap-1">
                                            <MapPin className="h-3 w-3" />{customer.address.split(',')[1]?.trim() ?? ''}
                                        </div>
                                    </div>
                                    <div className="text-center">
                                        <div className="font-semibold">{customer.totalOrders}</div>
                                        <div className="text-xs text-muted-foreground">{c.stats.orders}</div>
                                    </div>
                                    <div className="text-center">
                                        <div className="font-semibold">${customer.totalSpent.toFixed(2)}</div>
                                        <div className="text-xs text-muted-foreground">{c.spentLabel}</div>
                                    </div>
                                    <Badge variant="outline" className={CUSTOMER_STATUS_CONFIG[customer.status]}>
                                        {customer.status}
                                    </Badge>
                                </div>
                            </div>
                        ))}
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}
