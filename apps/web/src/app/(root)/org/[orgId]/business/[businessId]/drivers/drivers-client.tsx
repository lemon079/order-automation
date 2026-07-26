'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { 
    Card, CardHeader, CardTitle, CardContent, CardDescription,
    Badge, Button, Input, toast, PhoneNumberInput,
    Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose
} from '@repo/ui';
import { Truck, MapPin, Clock, Plus, Trash2, ShieldAlert, KeyRound, Loader2, Phone, MessageCircle, CalendarDays } from 'lucide-react';
import { PhoneNumber, formatPhoneForDisplay, formatDate } from '@repo/shared';
import { DRIVER_STATUS_CONFIG } from '@/lib/constants';
import { createDriverAction, deleteDriverAction, type Driver } from '@/app/actions/drivers';
import content from '@/lib/content.json';

const c = content.drivers;

interface DriversClientProps {
    initialDrivers: Driver[];
    orgId: string;
}

export default function DriversClient({ initialDrivers, orgId }: DriversClientProps) {
    const router = useRouter();
    const drivers = initialDrivers;
    const [loading, setLoading] = useState(false);
    const [dialogOpen, setDialogOpen] = useState(false);
    const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
    const [driverToDelete, setDriverToDelete] = useState<{ id: string, name: string } | null>(null);

    // Details modal
    const [detailsOpen, setDetailsOpen] = useState(false);
    const [selectedDriver, setSelectedDriver] = useState<Driver | null>(null);
    const openDetails = (driver: Driver) => { setSelectedDriver(driver); setDetailsOpen(true); };

    // Form State
    const [name, setName] = useState('');
    const [phone, setPhone] = useState('');
    const [pin, setPin] = useState('');

    // Compute Stats
    const totalDrivers = drivers.length;
    const activeDrivers = drivers.filter(d => d.is_active && d.active_order_count === 0).length;
    const busyDrivers = drivers.filter(d => d.is_active && d.active_order_count > 0).length;
    const totalActiveOrders = drivers.reduce((sum, d) => sum + d.active_order_count, 0);

    const handleAddDriver = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!name.trim()) { toast.error('Please enter name'); return; }
        if (!phone) { toast.error('Please enter phone number'); return; }
        if (pin.length < 4) { toast.error('PIN must be 4 digits'); return; }

        setLoading(true);
        try {
            const res = await createDriverAction(orgId, name.trim(), phone, pin);
            if (res.status === 200) {
                toast.success(res.message);
                setDialogOpen(false);
                setName('');
                setPhone('');
                setPin('');
                router.refresh();
            } else {
                toast.error(res.message || 'Failed to add driver');
            }
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'An error occurred');
        } finally {
            setLoading(false);
        }
    };

    const confirmDelete = (driverId: string, driverName: string) => {
        setDriverToDelete({ id: driverId, name: driverName });
        setDeleteDialogOpen(true);
    };

    const handleDeleteDriver = async () => {
        if (!driverToDelete) return;
        setLoading(true);
        try {
            const res = await deleteDriverAction(orgId, driverToDelete.id);
            if (res.status === 200) {
                toast.success(res.message);
                setDeleteDialogOpen(false);
                setDriverToDelete(null);
                router.refresh();
            } else {
                toast.error(res.message || 'Failed to delete driver');
            }
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'An error occurred');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                    <h1 className="text-3xl font-bold">{c.title}</h1>
                    <p className="text-muted-foreground">{c.subtitle}</p>
                </div>
                
                <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
                    <Button onClick={() => setDialogOpen(true)}>
                        <Plus className="h-4 w-4 mr-1.5" />
                        {c.addDriverLabel}
                    </Button>
                    <DialogContent className="sm:max-w-md">
                        <DialogHeader>
                            <DialogTitle>Add New Driver</DialogTitle>
                            <DialogDescription>
                                Create a driver account. They can immediately log into the Driver app using their phone number and PIN.
                            </DialogDescription>
                        </DialogHeader>
                        <form onSubmit={handleAddDriver} className="space-y-4 py-2">
                            <div className="space-y-2">
                                <label className="text-sm font-medium">Driver Full Name</label>
                                <Input 
                                    placeholder="e.g. Dan Swift"
                                    value={name}
                                    onChange={e => setName(e.target.value)}
                                    disabled={loading}
                                    required
                                />
                            </div>
                            <div className="space-y-2">
                                <label className="text-sm font-medium">Phone Number</label>
                                <PhoneNumberInput 
                                    value={phone}
                                    onChange={setPhone}
                                    disabled={loading}
                                />
                            </div>
                            <div className="space-y-2">
                                <label className="text-sm font-medium flex items-center gap-1">
                                    <KeyRound className="h-3.5 w-3.5" /> 4-Digit Security PIN
                                </label>
                                <Input 
                                    type="password"
                                    placeholder="••••"
                                    maxLength={4}
                                    value={pin}
                                    onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                                    disabled={loading}
                                    required
                                    className="tracking-widest font-mono"
                                />
                            </div>
                            <DialogFooter className="pt-2">
                                <DialogClose asChild>
                                    <Button type="button" variant="outline" disabled={loading}>
                                        Cancel
                                    </Button>
                                </DialogClose>
                                <Button type="submit" disabled={loading || !name || !phone || pin.length < 4}>
                                    {loading ? (
                                        <><Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> Adding...</>
                                    ) : (
                                        'Add Driver'
                                    )}
                                </Button>
                            </DialogFooter>
                        </form>
                    </DialogContent>
                </Dialog>
            </div>

            {/* Stats Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                    { label: c.stats.total, value: totalDrivers, icon: Truck },
                    { label: c.stats.onDelivery, value: busyDrivers, icon: Clock },
                    { label: 'Active Deliveries', value: totalActiveOrders, icon: MapPin },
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
                        {drivers.length === 0 ? (
                            <div className="text-center py-8 text-muted-foreground space-y-2">
                                <ShieldAlert className="h-8 w-8 mx-auto text-muted-foreground/60" />
                                <p className="text-sm">No drivers found. Add one above to get started!</p>
                            </div>
                        ) : (
                            drivers.map((driver) => {
                                const computedStatus = !driver.is_active 
                                    ? 'offline' 
                                    : driver.active_order_count > 0 
                                        ? 'busy' 
                                        : 'active';

                                return (
                                    <div
                                        key={driver.id}
                                        role="button"
                                        tabIndex={0}
                                        onClick={() => openDetails(driver)}
                                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetails(driver); } }}
                                        className="flex items-center justify-between p-4 border rounded-lg hover:bg-muted/50 transition cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    >
                                        <div className="flex items-center gap-4">
                                            <div className="h-12 w-12 rounded-full bg-primary/10 text-primary flex items-center justify-center font-semibold text-lg shrink-0">
                                                {driver.name.split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase()}
                                            </div>
                                            <div>
                                                <div className="font-semibold">{driver.name}</div>
                                                <div className="text-sm text-muted-foreground"><PhoneNumber value={driver.phone_number} /></div>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-6">
                                            <div className="text-center hidden sm:block">
                                                <div className="font-semibold">{driver.active_order_count}</div>
                                                <div className="text-xs text-muted-foreground">Active Orders</div>
                                            </div>
                                            <Badge variant="outline" className={DRIVER_STATUS_CONFIG[computedStatus]}>
                                                {computedStatus}
                                            </Badge>
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                className="text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                                                onClick={(e) => { e.stopPropagation(); confirmDelete(driver.id, driver.name); }}
                                                disabled={loading}
                                            >
                                                {loading && driverToDelete?.id === driver.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                                            </Button>
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>
                </CardContent>
            </Card>

            {/* Driver Details Dialog */}
            <Dialog open={detailsOpen} onOpenChange={setDetailsOpen}>
                <DialogContent className="sm:max-w-md">
                    {selectedDriver && (() => {
                        const status = !selectedDriver.is_active
                            ? 'offline'
                            : selectedDriver.active_order_count > 0
                                ? 'busy'
                                : 'active';
                        const rows = [
                            { icon: Phone, label: 'Phone number', value: formatPhoneForDisplay(selectedDriver.phone_number) },
                            { icon: MessageCircle, label: 'WhatsApp number', value: formatPhoneForDisplay(selectedDriver.whatsapp_number, '—') },
                            { icon: MapPin, label: 'Active deliveries', value: String(selectedDriver.active_order_count) },
                            { icon: CalendarDays, label: 'Driver since', value: formatDate(selectedDriver.created_at) },
                        ];
                        return (
                            <>
                                <DialogHeader>
                                    <div className="flex items-center gap-4">
                                        <div className="h-14 w-14 rounded-full bg-primary/10 text-primary flex items-center justify-center font-semibold text-xl shrink-0">
                                            {selectedDriver.name.split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase()}
                                        </div>
                                        <div className="space-y-1.5 text-left">
                                            <DialogTitle className="text-xl">{selectedDriver.name}</DialogTitle>
                                            <Badge variant="outline" className={DRIVER_STATUS_CONFIG[status]}>{status}</Badge>
                                        </div>
                                    </div>
                                    <DialogDescription className="sr-only">Driver details</DialogDescription>
                                </DialogHeader>
                                <div className="rounded-lg border divide-y px-4">
                                    {rows.map(({ icon: Icon, label, value }) => (
                                        <div key={label} className="flex items-center justify-between py-3 text-sm gap-4">
                                            <span className="flex items-center gap-2 text-muted-foreground">
                                                <Icon className="h-4 w-4" /> {label}
                                            </span>
                                            <span className="font-medium text-right break-all">{value}</span>
                                        </div>
                                    ))}
                                </div>
                                <DialogFooter className="pt-2">
                                    <Button
                                        variant="outline"
                                        className="text-destructive border-destructive/30 hover:bg-destructive/10 hover:text-destructive"
                                        onClick={() => { setDetailsOpen(false); confirmDelete(selectedDriver.id, selectedDriver.name); }}
                                        disabled={loading}
                                    >
                                        <Trash2 className="h-4 w-4 mr-1.5" /> Delete Driver
                                    </Button>
                                    <DialogClose asChild>
                                        <Button>Close</Button>
                                    </DialogClose>
                                </DialogFooter>
                            </>
                        );
                    })()}
                </DialogContent>
            </Dialog>

            {/* Delete Confirmation Dialog */}
            <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Delete Driver</DialogTitle>
                        <DialogDescription>
                            Are you sure you want to delete <span className="font-semibold text-foreground">{driverToDelete?.name}</span>? This action cannot be undone.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <DialogClose asChild>
                            <Button variant="outline" disabled={loading}>Cancel</Button>
                        </DialogClose>
                        <Button 
                            variant="destructive" 
                            onClick={handleDeleteDriver}
                            disabled={loading}
                        >
                            {loading && driverToDelete ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Trash2 className="h-4 w-4 mr-2" />}
                            Delete Driver
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
