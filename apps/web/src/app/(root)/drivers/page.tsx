'use client';

import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@repo/ui';
import { Badge } from '@repo/ui';
import { Button } from '@repo/ui';
import { Truck, MapPin, Package, Clock } from 'lucide-react';
import { DRIVER_STATUS_CONFIG } from '@/lib/constants';
import content from '@/lib/content.json';

const c = content.drivers;

// Mock Drivers Data
const mockDrivers = [
    { id: 'DRV-001', name: 'John Smith', phone: '+1 555-0101', status: 'active', currentLocation: 'Downtown NYC', deliveries: 12, rating: 4.8, vehicle: 'Van - ABC123' },
    { id: 'DRV-002', name: 'Sarah Johnson', phone: '+1 555-0102', status: 'active', currentLocation: 'Upper East Side', deliveries: 8, rating: 4.9, vehicle: 'Truck - DEF456' },
    { id: 'DRV-003', name: 'Mike Wilson', phone: '+1 555-0103', status: 'busy', currentLocation: 'Brooklyn', deliveries: 15, rating: 4.7, vehicle: 'Van - GHI789' },
    { id: 'DRV-004', name: 'Emily Davis', phone: '+1 555-0104', status: 'offline', currentLocation: 'Queens', deliveries: 3, rating: 4.5, vehicle: 'Bike - JKL012' },
];

export default function DriversPage() {
    const totalDrivers = mockDrivers.length;
    const activeDrivers = mockDrivers.filter(d => d.status === 'active').length;
    const busyDrivers = mockDrivers.filter(d => d.status === 'busy').length;
    const totalDeliveries = mockDrivers.reduce((sum, d) => sum + d.deliveries, 0);

    return (
        <div className="space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                    <h1 className="text-3xl font-bold">{c.title}</h1>
                    <p className="text-muted-foreground">{c.subtitle}</p>
                </div>
                <Button>{c.addDriverLabel}</Button>
            </div>

            {/* Stats */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                    { label: c.stats.total, value: totalDrivers, icon: Truck },
                    { label: c.stats.active, value: activeDrivers, icon: Package },
                    { label: c.stats.onDelivery, value: busyDrivers, icon: MapPin },
                    { label: c.stats.deliveries, value: totalDeliveries, icon: Clock },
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

            {/* Drivers List */}
            <Card>
                <CardHeader>
                    <CardTitle>{c.list.title}</CardTitle>
                    <CardDescription>{c.list.description}</CardDescription>
                </CardHeader>
                <CardContent>
                    <div className="space-y-4">
                        {mockDrivers.map((driver) => (
                            <div key={driver.id} className="flex items-center justify-between p-4 border rounded-lg hover:bg-muted/50 transition">
                                <div className="flex items-center gap-4">
                                    <div className="h-12 w-12 rounded-full bg-muted flex items-center justify-center font-semibold text-lg">
                                        {driver.name.split(' ').map(n => n[0]).join('')}
                                    </div>
                                    <div>
                                        <div className="font-semibold">{driver.name}</div>
                                        <div className="text-sm text-muted-foreground">{driver.phone}</div>
                                        <div className="text-sm text-muted-foreground flex items-center gap-1">
                                            <MapPin className="h-3 w-3" />
                                            {driver.currentLocation}
                                        </div>
                                    </div>
                                </div>
                                <div className="flex items-center gap-6">
                                    <div className="text-center hidden md:block">
                                        <div className="font-semibold">{driver.vehicle}</div>
                                        <div className="text-xs text-muted-foreground">Vehicle</div>
                                    </div>
                                    <div className="text-center">
                                        <div className="font-semibold">{driver.deliveries}</div>
                                        <div className="text-xs text-muted-foreground">{c.deliveriesLabel}</div>
                                    </div>
                                    <div className="text-center">
                                        <div className="font-semibold">⭐ {driver.rating}</div>
                                        <div className="text-xs text-muted-foreground">Rating</div>
                                    </div>
                                    <Badge variant="outline" className={DRIVER_STATUS_CONFIG[driver.status]}>
                                        {driver.status}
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
