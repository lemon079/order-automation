'use client';

import { useRouter } from 'next/navigation';
import { useForm, useFieldArray, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useCreateOrder } from '@repo/shared';
import { createOrderSchema, type CreateOrderInput } from '@repo/shared';
import { type Product } from '@/app/actions/products';
import { Button, Input, Label, Card, CardHeader, CardTitle, CardContent, toast, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@repo/ui';
import { Loader2, Plus, Trash2, ChevronDown, ChevronUp } from 'lucide-react';
import { ROUTES } from '@/lib/constants';
import { useState, useEffect } from 'react';

export default function OrderFormClient({ initialProducts, orgId }: { initialProducts: Product[], orgId: string }) {
    const router = useRouter();
    const { mutateAsync: createOrder, isPending } = useCreateOrder();
    const [showPickup, setShowPickup] = useState(false);

    const {
        register,
        control,
        handleSubmit,
        setValue,
        formState: { errors },
    } = useForm({
        resolver: zodResolver(createOrderSchema),
        defaultValues: {
            items: [{ name: '', quantity: 1, price: 0 }],
            total_amount: 0,
            delivery_fee: 0,
            payment_method: 'cod',
            payment_status: 'unpaid',
        },
    });

    const { fields, append, remove } = useFieldArray({
        control,
        name: 'items',
    });

    const items = useWatch({
        control,
        name: 'items',
    });

    const deliveryFee = useWatch({
        control,
        name: 'delivery_fee',
    });

    const totalAmount = useWatch({
        control,
        name: 'total_amount',
    });

    // Auto calculate totals
    useEffect(() => {
        const itemsTotal = items?.reduce((sum, item) => sum + ((item.quantity || 0) * (item.price || 0)), 0) || 0;
        const total = itemsTotal + (Number(deliveryFee) || 0);
        setValue('total_amount', total);
    }, [items, deliveryFee, setValue]);

    const handleProductSelect = (index: number, productId: string) => {
        if (productId === 'custom') {
            setValue(`items.${index}.product_id`, undefined);
            setValue(`items.${index}.name`, '');
            setValue(`items.${index}.price`, 0);
            return;
        }

        const product = initialProducts.find(p => p.id === productId);
        if (product) {
            setValue(`items.${index}.product_id`, product.id);
            setValue(`items.${index}.name`, product.name);
            setValue(`items.${index}.price`, product.price);
        }
    };

    const onSubmit = async (data: any) => {
        try {
            await createOrder({ ...data, orgId });
            toast.success('Order created successfully!');
            router.push(ROUTES.orders(orgId));
            router.refresh();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to create order');
        }
    };

    return (
        <div className="page-container max-w-4xl mx-auto">
            <div className="page-header">
                <h1 className="page-title">New Order</h1>
                <p className="page-description">Enter order details below</p>
            </div>

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-6 pb-20">
                {/* Customer Details */}
                <Card>
                    <CardHeader>
                        <CardTitle>Customer Details</CardTitle>
                    </CardHeader>
                    <CardContent className="form-section">
                        <div className="space-y-2">
                            <Label htmlFor="customer_name">Name *</Label>
                            <Input
                                id="customer_name"
                                {...register('customer_name')}
                                placeholder="John Doe"
                            />
                            {errors.customer_name && (
                                <p className="field-error">{errors.customer_name.message}</p>
                            )}
                        </div>

                        <div className="form-grid">
                            <div className="space-y-2">
                                <Label htmlFor="customer_phone">Phone *</Label>
                                <Input
                                    id="customer_phone"
                                    {...register('customer_phone')}
                                    placeholder="+1234567890"
                                />
                                {errors.customer_phone && (
                                    <p className="field-error">{errors.customer_phone.message}</p>
                                )}
                            </div>
                        </div>
                    </CardContent>
                </Card>

                {/* Items */}
                <Card>
                    <CardHeader>
                        <CardTitle>Items</CardTitle>
                    </CardHeader>
                    <CardContent className="form-section">
                        {fields.map((field, index) => {
                            const isCustom = items?.[index]?.product_id === undefined && items?.[index]?.name !== '';

                            return (
                                <div key={field.id} className="flex gap-4 items-end bg-muted/20 p-4 rounded-lg border">
                                    <div className="flex-1 grid grid-cols-12 gap-4">
                                        <div className="col-span-5 space-y-2">
                                            <Label>Product *</Label>
                                            <Select
                                                onValueChange={(val) => handleProductSelect(index, val)}
                                                defaultValue={items?.[index]?.product_id || (isCustom ? 'custom' : undefined)}
                                            >
                                                <SelectTrigger>
                                                    <SelectValue placeholder="Select a product" />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {initialProducts.map(p => (
                                                        <SelectItem key={p.id} value={p.id}>
                                                            {p.name} (${p.price})
                                                        </SelectItem>
                                                    ))}
                                                    <SelectItem value="custom" className="font-semibold text-primary">
                                                        + Custom Item (Not in inventory)
                                                    </SelectItem>
                                                </SelectContent>
                                            </Select>

                                            {/* Show name input if it's a custom item */}
                                            {(items?.[index]?.product_id === undefined) && (
                                                <Input
                                                    {...register(`items.${index}.name`)}
                                                    placeholder="Enter custom item name"
                                                    className="mt-2"
                                                />
                                            )}

                                            {errors.items?.[index]?.name && (
                                                <p className="text-sm text-destructive mt-1">
                                                    {errors.items[index]?.name?.message}
                                                </p>
                                            )}
                                        </div>

                                        <div className="col-span-2 space-y-2">
                                            <Label>Quantity *</Label>
                                            <Input
                                                type="number"
                                                min="1"
                                                {...register(`items.${index}.quantity`, {
                                                    valueAsNumber: true,
                                                })}
                                            />
                                            {errors.items?.[index]?.quantity && (
                                                <p className="text-sm text-destructive mt-1">
                                                    {errors.items[index]?.quantity?.message}
                                                </p>
                                            )}
                                        </div>

                                        <div className="col-span-3 space-y-2">
                                            <Label>Price (Each)</Label>
                                            <Input
                                                type="number"
                                                min="0"
                                                step="0.01"
                                                {...register(`items.${index}.price`, {
                                                    valueAsNumber: true,
                                                })}
                                                disabled={!!items?.[index]?.product_id}
                                            />
                                        </div>

                                        <div className="col-span-2 space-y-2 flex flex-col justify-end pb-2">
                                            <div className="text-sm font-medium text-right text-muted-foreground">
                                                Total: ${((items?.[index]?.quantity || 0) * (items?.[index]?.price || 0)).toFixed(2)}
                                            </div>
                                        </div>
                                    </div>

                                    {fields.length > 1 && (
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            onClick={() => remove(index)}
                                            className="text-destructive hover:bg-destructive/10"
                                        >
                                            <Trash2 className="size-4" />
                                        </Button>
                                    )}
                                </div>
                            );
                        })}

                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => append({ name: '', quantity: 1, price: 0 })}
                            className="w-full border-dashed"
                        >
                            <Plus className="size-4 mr-2" />
                            Add Another Item
                        </Button>

                        {errors.items && typeof errors.items.message === 'string' && (
                            <p className="text-sm text-destructive">{errors.items.message}</p>
                        )}
                    </CardContent>
                </Card>

                {/* Drop-off Location */}
                <Card>
                    <CardHeader>
                        <CardTitle>Delivery Address (Drop-off)</CardTitle>
                    </CardHeader>
                    <CardContent className="form-section">
                        <div className="space-y-2">
                            <Label htmlFor="dropoff_address">Address *</Label>
                            <textarea
                                id="dropoff_address"
                                {...register('dropoff_address')}
                                className="w-full min-h-[80px] px-3 py-2 border rounded-md"
                                placeholder="456 Oak Ave, City, State ZIP"
                            />
                            {errors.dropoff_address && (
                                <p className="text-sm text-destructive mt-1">{errors.dropoff_address.message}</p>
                            )}
                        </div>

                        <div className="form-grid">
                            <div className="space-y-2">
                                <Label htmlFor="dropoff_contact_name">Contact Name</Label>
                                <Input
                                    id="dropoff_contact_name"
                                    {...register('dropoff_contact_name')}
                                    placeholder="Optional"
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="dropoff_contact_phone">Contact Phone</Label>
                                <Input
                                    id="dropoff_contact_phone"
                                    {...register('dropoff_contact_phone')}
                                    placeholder="Optional"
                                />
                            </div>
                        </div>

                        <div className="form-grid">
                            <div className="space-y-2">
                                <Label htmlFor="dropoff_time_window_start">Time Window Start</Label>
                                <Input
                                    id="dropoff_time_window_start"
                                    type="datetime-local"
                                    {...register('dropoff_time_window_start')}
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="dropoff_time_window_end">Time Window End</Label>
                                <Input
                                    id="dropoff_time_window_end"
                                    type="datetime-local"
                                    {...register('dropoff_time_window_end')}
                                />
                            </div>
                        </div>
                    </CardContent>
                </Card>

                {/* Pickup Location Toggle */}
                <Card className="bg-muted/10">
                    <CardHeader className="cursor-pointer" onClick={() => setShowPickup(!showPickup)}>
                        <div className="flex items-center justify-between">
                            <CardTitle className="text-base flex items-center">
                                Custom Pickup Location
                                <span className="text-muted-foreground text-sm font-normal ml-2">
                                    (Defaults to your business address)
                                </span>
                            </CardTitle>
                            {showPickup ? <ChevronUp className="size-5" /> : <ChevronDown className="size-5" />}
                        </div>
                    </CardHeader>
                    {showPickup && (
                        <CardContent className="form-section pt-0">
                            <div className="space-y-2">
                                <Label htmlFor="pickup_address">Address</Label>
                                <textarea
                                    id="pickup_address"
                                    {...register('pickup_address')}
                                    className="w-full min-h-[80px] px-3 py-2 border rounded-md bg-background"
                                    placeholder="123 Main St, City, State ZIP"
                                />
                                {errors.pickup_address && (
                                    <p className="field-error">{errors.pickup_address.message}</p>
                                )}
                            </div>

                            <div className="form-grid">
                                <div className="space-y-2">
                                    <Label htmlFor="pickup_contact_name">Contact Name</Label>
                                    <Input
                                        id="pickup_contact_name"
                                        {...register('pickup_contact_name')}
                                        placeholder="Optional"
                                        className="bg-background"
                                    />
                                </div>

                                <div className="space-y-2">
                                    <Label htmlFor="pickup_contact_phone">Contact Phone</Label>
                                    <Input
                                        id="pickup_contact_phone"
                                        {...register('pickup_contact_phone')}
                                        placeholder="Optional"
                                        className="bg-background"
                                    />
                                </div>
                            </div>
                        </CardContent>
                    )}
                </Card>

                {/* Notes */}
                <Card>
                    <CardHeader>
                        <CardTitle>Notes</CardTitle>
                    </CardHeader>
                    <CardContent className="form-section">
                        <div className="space-y-2">
                            <Label htmlFor="special_instructions">Special Instructions</Label>
                            <textarea
                                id="special_instructions"
                                {...register('special_instructions')}
                                className="w-full min-h-[80px] px-3 py-2 border rounded-md"
                                placeholder="Any special delivery instructions..."
                            />
                        </div>
                    </CardContent>
                </Card>

                {/* Financials & Checkout (Fixed Bottom Bar) */}
                <div className="fixed bottom-0 left-0 lg:left-64 right-0 border-t bg-background/95 backdrop-blur shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)] p-4 z-10">
                    <div className="max-w-4xl mx-auto flex items-center justify-between gap-6">

                        <div className="flex gap-4">
                            <div className="space-y-1">
                                <Label className="text-xs text-muted-foreground">Delivery Fee</Label>
                                <div className="relative">
                                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">$</span>
                                    <Input
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        {...register('delivery_fee', { valueAsNumber: true })}
                                        className="w-24 pl-6 h-9"
                                    />
                                </div>
                            </div>

                            <div className="space-y-1">
                                <Label className="text-xs text-muted-foreground">Payment Method</Label>
                                <Select onValueChange={(val: any) => setValue('payment_method', val)} defaultValue="cod">
                                    <SelectTrigger className="w-32 h-9">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="cod">COD</SelectItem>
                                        <SelectItem value="jazzcash">Jazzcash</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="space-y-1">
                                <Label className="text-xs text-muted-foreground">Payment Status</Label>
                                <Select onValueChange={(val: any) => setValue('payment_status', val)} defaultValue="unpaid">
                                    <SelectTrigger className="w-32 h-9">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="unpaid">Unpaid</SelectItem>
                                        <SelectItem value="paid">Paid</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        <div className="flex items-center gap-6">
                            <div className="text-right">
                                <p className="text-sm text-muted-foreground">Order Total</p>
                                <p className="text-2xl font-bold">${totalAmount?.toFixed(2) || '0.00'}</p>
                            </div>
                            <div className="flex gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => router.push(ROUTES.orders(orgId))}
                                    disabled={isPending}
                                    size="lg"
                                >
                                    Cancel
                                </Button>
                                <Button type="submit" disabled={isPending} size="lg">
                                    {isPending && <Loader2 className="size-4 mr-2 animate-spin" />}
                                    Create Order
                                </Button>
                            </div>
                        </div>
                    </div>
                </div>
            </form>
        </div>
    );
}
