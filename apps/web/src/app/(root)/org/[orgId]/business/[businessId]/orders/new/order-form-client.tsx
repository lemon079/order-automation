'use client';

import { useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { Controller, useForm, useFieldArray, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useCreateOrder, createOrderSchema, type CreateOrderInput } from '@repo/shared';
import { type Product } from '@/app/actions/products';
import {
    Button,
    Input,
    Label,
    Card,
    CardHeader,
    CardTitle,
    CardContent,
    toast,
    PhoneNumberInput,
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@repo/ui';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { ROUTES } from '@/lib/constants';
import { formatPKR } from '@/lib/format';
import { LocationPicker } from '@/components/orders/location-picker';

export default function OrderFormClient({
    initialProducts,
    orgId,
    businessId: businessIdProp,
}: {
    initialProducts: Product[];
    orgId: string;
    businessId?: string;
}) {
    const router = useRouter();
    const params = useParams();
    const businessId = businessIdProp || (params?.businessId as string) || '';
    const { mutateAsync: createOrder, isPending } = useCreateOrder();

    const {
        register,
        control,
        handleSubmit,
        setValue,
        formState: { errors },
    } = useForm({
        resolver: zodResolver(createOrderSchema),
        defaultValues: {
            customer_name: '',
            customer_phone: '',
            dropoff_address: '',
            items: [{ name: '', quantity: 1, price: 0 }],
            total_amount: 0,
            delivery_fee: 0,
            payment_method: 'cod' as const,
            payment_status: 'unpaid' as const,
        },
    });

    const { fields, append, remove } = useFieldArray({
        control,
        name: 'items',
    });

    const items = useWatch({ control, name: 'items' });
    const deliveryFee = useWatch({ control, name: 'delivery_fee' });
    const totalAmount = useWatch({ control, name: 'total_amount' });
    const dropoffAddress = useWatch({ control, name: 'dropoff_address' }) || '';
    const paymentMethod = useWatch({ control, name: 'payment_method' }) || 'cod';
    const paymentStatus = useWatch({ control, name: 'payment_status' }) || 'unpaid';

    useEffect(() => {
        const itemsTotal =
            items?.reduce((sum, item) => sum + ((item.quantity || 0) * (item.price || 0)), 0) || 0;
        const total = itemsTotal + (Number(deliveryFee) || 0);
        setValue('total_amount', total);
    }, [items, deliveryFee, setValue]);

    const handleProductSelect = (index: number, productId: string) => {
        if (productId === 'custom') {
            setValue(`items.${index}.product_id`, undefined, { shouldValidate: true });
            setValue(`items.${index}.name`, '', { shouldValidate: true });
            setValue(`items.${index}.price`, 0, { shouldValidate: true });
            return;
        }

        const product = initialProducts.find((p) => p.id === productId);
        if (product) {
            setValue(`items.${index}.product_id`, product.id, { shouldValidate: true });
            setValue(`items.${index}.name`, product.name, { shouldValidate: true });
            setValue(`items.${index}.price`, product.price, { shouldValidate: true });
        }
    };

    const onSubmit = async (data: CreateOrderInput) => {
        try {
            await createOrder({ ...data, orgId, businessId });
            toast.success('Order created successfully!');
            router.push(ROUTES.orders(orgId, businessId));
            router.refresh();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to create order');
        }
    };

    return (
        <div className="page-container max-w-6xl mx-auto">
            <div className="page-header">
                <h1 className="page-title">New Order</h1>
                <p className="page-description">Enter order details below</p>
            </div>

            <form onSubmit={handleSubmit(onSubmit)} className="pb-20">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    <div className="lg:col-span-8 space-y-6">
                        <Card>
                            <CardHeader>
                                <CardTitle>Items</CardTitle>
                            </CardHeader>
                            <CardContent className="form-section">
                                {fields.map((field, index) => {
                                    const currentProductId = items?.[index]?.product_id;
                                    const isCustom = !currentProductId;

                                    return (
                                        <div key={field.id} className="flex flex-col sm:flex-row gap-4 sm:items-end bg-muted/20 p-4 rounded-lg border">
                                            <div className="flex-1 grid grid-cols-1 sm:grid-cols-12 gap-4 w-full">
                                                <div className="sm:col-span-5 space-y-2">
                                                    <Label>Product *</Label>
                                                    <Select
                                                        value={currentProductId ?? 'custom'}
                                                        onValueChange={(val) => handleProductSelect(index, val)}
                                                    >
                                                        <SelectTrigger>
                                                            <SelectValue placeholder="Select a product" />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            {initialProducts.map((p) => (
                                                                <SelectItem key={p.id} value={p.id}>
                                                                    {p.name} ({formatPKR(p.price)})
                                                                </SelectItem>
                                                            ))}
                                                            <SelectItem value="custom" className="font-semibold text-primary">
                                                                + Custom Item (Not in inventory)
                                                            </SelectItem>
                                                        </SelectContent>
                                                    </Select>

                                                    {isCustom && (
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

                                                <div className="sm:col-span-2 space-y-2">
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

                                                <div className="sm:col-span-3 space-y-2">
                                                    <Label>Price (Each)</Label>
                                                    <Input
                                                        type="number"
                                                        min="0"
                                                        step="0.01"
                                                        {...register(`items.${index}.price`, {
                                                            valueAsNumber: true,
                                                        })}
                                                        disabled={!isCustom}
                                                    />
                                                    {errors.items?.[index]?.price && (
                                                        <p className="text-sm text-destructive mt-1">
                                                            {errors.items[index]?.price?.message}
                                                        </p>
                                                    )}
                                                </div>

                                                <div className="sm:col-span-2 space-y-2 flex flex-col justify-end pb-2">
                                                    <div className="text-sm font-medium sm:text-right text-muted-foreground">
                                                        Total: {formatPKR((items?.[index]?.quantity || 0) * (items?.[index]?.price || 0))}
                                                    </div>
                                                </div>
                                            </div>

                                            {fields.length > 1 && (
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    onClick={() => remove(index)}
                                                    className="text-destructive hover:bg-destructive/10 self-end"
                                                    aria-label="Remove item"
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
                                        className="w-full min-h-[80px] max-h-[160px] resize-y px-3 py-2 border rounded-md"
                                        placeholder="Any special delivery instructions..."
                                    />
                                </div>
                            </CardContent>
                        </Card>
                    </div>

                    <div className="lg:col-span-4 space-y-6">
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

                                <div className="space-y-2">
                                    <Label htmlFor="customer_phone">Phone *</Label>
                                    <Controller
                                        control={control}
                                        name="customer_phone"
                                        render={({ field }) => (
                                            <PhoneNumberInput
                                                value={field.value ?? ''}
                                                onChange={field.onChange}
                                                disabled={isPending}
                                            />
                                        )}
                                    />
                                    {errors.customer_phone && (
                                        <p className="field-error">{errors.customer_phone.message}</p>
                                    )}
                                </div>
                            </CardContent>
                        </Card>

                        <Card>
                            <CardHeader>
                                <CardTitle>Delivery Address (Drop-off)</CardTitle>
                            </CardHeader>
                            <CardContent className="form-section">
                                <div className="space-y-2">
                                    <Label htmlFor="dropoff_address">Address *</Label>
                                    <LocationPicker
                                        id="dropoff_address"
                                        value={dropoffAddress}
                                        onAddressChange={(v) => setValue('dropoff_address', v, { shouldValidate: true })}
                                        placeholder="456 Oak Ave, City, State ZIP"
                                        error={errors.dropoff_address?.message}
                                    />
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
                    </div>
                </div>

                <div className="sticky bottom-6 z-10 mt-8">
                    <Card className="shadow-lg border-border/50 bg-background/95 backdrop-blur-md">
                        <CardContent className="p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
                            <div className="flex flex-col sm:flex-row gap-4 w-full md:w-auto">
                                <div className="space-y-1 w-full sm:w-auto">
                                    <Label className="text-xs text-muted-foreground">Delivery Fee</Label>
                                    <div className="relative">
                                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">Rs</span>
                                        <Input
                                            type="number"
                                            min="0"
                                            step="0.01"
                                            {...register('delivery_fee', { valueAsNumber: true })}
                                            className="w-full sm:w-28 pl-9 h-9"
                                        />
                                    </div>
                                    {errors.delivery_fee && (
                                        <p className="text-xs text-destructive">{errors.delivery_fee.message}</p>
                                    )}
                                </div>

                                <div className="space-y-1 w-full sm:w-auto">
                                    <Label className="text-xs text-muted-foreground">Payment Method</Label>
                                    <Select
                                        value={paymentMethod}
                                        onValueChange={(val: 'cod' | 'jazzcash') => setValue('payment_method', val)}
                                    >
                                        <SelectTrigger className="w-full sm:w-32 h-9">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="cod">COD</SelectItem>
                                            <SelectItem value="jazzcash">Jazzcash</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>

                                <div className="space-y-1 w-full sm:w-auto">
                                    <Label className="text-xs text-muted-foreground">Payment Status</Label>
                                    <Select
                                        value={paymentStatus}
                                        onValueChange={(val: 'unpaid' | 'paid') => setValue('payment_status', val)}
                                    >
                                        <SelectTrigger className="w-full sm:w-32 h-9">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="unpaid">Unpaid</SelectItem>
                                            <SelectItem value="paid">Paid</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>

                            <div className="flex items-center justify-between md:justify-end gap-6 w-full md:w-auto border-t md:border-t-0 pt-4 md:pt-0">
                                <div className="text-right">
                                    <p className="text-sm text-muted-foreground">Order Total</p>
                                    <p className="text-2xl font-bold">{formatPKR(totalAmount || 0)}</p>
                                </div>
                                <Button type="submit" disabled={isPending} size="lg">
                                    {isPending && <Loader2 className="size-4 mr-2 animate-spin" />}
                                    Create Order
                                </Button>
                            </div>
                        </CardContent>
                    </Card>
                </div>
            </form>
        </div>
    );
}
