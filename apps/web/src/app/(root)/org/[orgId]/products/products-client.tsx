"use client";

import { useState, useRef } from "react";
import {
    Button, Dialog, DialogContent, DialogHeader, DialogTitle,
    DialogDescription, DialogFooter, DialogClose, Input, Label, toast,
    Badge, Select, SelectContent, SelectItem, SelectTrigger, SelectValue
} from "@repo/ui";
import { Plus, Minus, Upload, Trash2, Loader2, Edit2, Check, X } from "lucide-react";
import { type ColumnDef } from "@tanstack/react-table";
import { DataTable } from "./data-table";
import {
    type Product,
    createProductAction,
    deleteProductAction,
    importProductsAction,
    updateProductAction
} from "@/app/actions/products";
import Papa from "papaparse";

/**
 * Stepper control for inline numeric editing.
 * Built from the existing Button + Input primitives (joined into one group)
 * instead of a native <input type="number">, whose browser-drawn spin
 * buttons are low-contrast and overlap the value on hover.
 *
 * Defined at module scope (not inside ProductsClient) so it isn't
 * recreated - and doesn't lose focus - on every parent re-render.
 */
function NumberStepper({
    value,
    onChange,
    min = 0,
    step = 1,
    allowDecimal = false,
    ariaLabel,
    inputWidthClassName = "w-14",
    onEnter,
    onEscape,
}: {
    value: string;
    onChange: (value: string) => void;
    min?: number;
    step?: number;
    allowDecimal?: boolean;
    ariaLabel: string;
    inputWidthClassName?: string;
    onEnter?: () => void;
    onEscape?: () => void;
}) {
    const pattern = allowDecimal ? /^\d*\.?\d*$/ : /^\d*$/;
    const numericValue = parseFloat(value);
    const atMin = !isNaN(numericValue) && numericValue <= min;

    const round = (n: number) => (allowDecimal ? Math.round(n * 100) / 100 : Math.round(n));

    const adjust = (delta: number) => {
        const current = isNaN(numericValue) ? 0 : numericValue;
        onChange(String(Math.max(min, round(current + delta))));
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === "Enter") onEnter?.();
        else if (e.key === "Escape") onEscape?.();
        else if (e.key === "ArrowUp") { e.preventDefault(); adjust(step); }
        else if (e.key === "ArrowDown") { e.preventDefault(); adjust(-step); }
    };

    return (
        <div className="inline-flex h-8 items-center" role="group" aria-label={ariaLabel}>
            <Button
                type="button"
                variant="outline"
                size="icon"
                tabIndex={-1}
                disabled={atMin}
                onClick={() => adjust(-step)}
                aria-label={`Decrease ${ariaLabel}`}
                className="h-8 w-7 shrink-0 rounded-r-none border-r-0 text-muted-foreground hover:text-foreground"
            >
                <Minus className="h-3 w-3" />
            </Button>
            <Input
                type="text"
                inputMode={allowDecimal ? "decimal" : "numeric"}
                value={value}
                onChange={(e) => {
                    const v = e.target.value;
                    if (v === "" || pattern.test(v)) onChange(v);
                }}
                onKeyDown={handleKeyDown}
                aria-label={ariaLabel}
                className={`h-8 ${inputWidthClassName} shrink-0 rounded-none border-x-0 px-1 text-center text-sm focus-visible:z-10 focus-visible:relative`}
            />
            <Button
                type="button"
                variant="outline"
                size="icon"
                tabIndex={-1}
                onClick={() => adjust(step)}
                aria-label={`Increase ${ariaLabel}`}
                className="h-8 w-7 shrink-0 rounded-l-none border-l-0 text-muted-foreground hover:text-foreground"
            >
                <Plus className="h-3 w-3" />
            </Button>
        </div>
    );
}

export default function ProductsClient({ initialProducts, orgId }: { initialProducts: Product[], orgId: string }) {
    const [products, setProducts] = useState<Product[]>(initialProducts);

    // UI State
    const [loading, setLoading] = useState(false);

    // Add Modal State
    const [addModalOpen, setAddModalOpen] = useState(false);
    const [name, setName] = useState("");
    const [price, setPrice] = useState("");
    const [quantity, setQuantity] = useState("");

    // Delete Modal State
    const [deleteModalOpen, setDeleteModalOpen] = useState(false);
    const [productToDelete, setProductToDelete] = useState<Product | null>(null);

    // Import State
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [importLoading, setImportLoading] = useState(false);

    // Inline Editing State
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editPrice, setEditPrice] = useState<string>("");
    const [editQuantity, setEditQuantity] = useState<string>("");
    const [saveLoading, setSaveLoading] = useState(false);

    // Filter State
    const [stockFilter, setStockFilter] = useState<string>("all");

    const handleAddProduct = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!name.trim()) return toast.error("Please enter a product name");
        if (!price || isNaN(Number(price))) return toast.error("Please enter a valid price");
        if (!quantity || isNaN(Number(quantity))) return toast.error("Please enter a valid quantity");

        setLoading(true);
        try {
            const res = await createProductAction(orgId, name.trim(), Number(price), Number(quantity));
            if (res.status === 200) {
                toast.success(res.message);
                setAddModalOpen(false);
                setName("");
                setPrice("");
                setQuantity("");
                // In a real app we'd refresh from server, but for now we'll do an optimistic-ish reload or use router.refresh() 
                // Since this component is driven by server props, router.refresh() works well, but we need useRouter for that.
                window.location.reload();
            } else {
                toast.error(res.message);
            }
        } catch {
            toast.error("An error occurred");
        } finally {
            setLoading(false);
        }
    };

    const confirmDelete = (product: Product) => {
        setProductToDelete(product);
        setDeleteModalOpen(true);
    };

    const handleDeleteProduct = async () => {
        if (!productToDelete) return;
        setLoading(true);
        try {
            const res = await deleteProductAction(orgId, productToDelete.id);
            if (res.status === 200) {
                toast.success(res.message);
                setDeleteModalOpen(false);
                setProductToDelete(null);
                window.location.reload();
            } else {
                toast.error(res.message);
            }
        } catch {
            toast.error("An error occurred");
        } finally {
            setLoading(false);
        }
    };

    const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setImportLoading(true);
        Papa.parse(file, {
            header: true,
            skipEmptyLines: true,
            complete: async (results) => {
                try {
                    // Expecting CSV headers: name, price, quantity
                    const parsedData = results.data as Record<string, string | undefined>[];
                    const parsedProducts = parsedData.map((row) => ({
                        name: String(row.name || row.Name || ""),
                        price: Number(row.price || row.Price || 0),
                        in_stock_quantity: Number(row.quantity || row.Quantity || row.in_stock_quantity || 0)
                    })).filter((p) => p.name !== ""); // Filter out rows without a name

                    if (parsedProducts.length === 0) {
                        toast.error("No valid products found in CSV. Ensure columns 'name', 'price', and 'quantity' exist.");
                        setImportLoading(false);
                        return;
                    }

                    const res = await importProductsAction(orgId, parsedProducts);
                    if (res.status === 200) {
                        toast.success(res.message);
                        window.location.reload();
                    } else {
                        toast.error(res.message);
                    }
                } catch {
                    toast.error("Error importing products");
                } finally {
                    setImportLoading(false);
                    if (fileInputRef.current) fileInputRef.current.value = "";
                }
            },
            error: (error) => {
                toast.error("Failed to parse CSV: " + error.message);
                setImportLoading(false);
            }
        });
    };

    const handleEditStart = (product: Product) => {
        setEditingId(product.id);
        setEditPrice(product.price.toString());
        setEditQuantity(product.in_stock_quantity.toString());
    };

    const handleEditCancel = () => {
        setEditingId(null);
        setEditPrice("");
        setEditQuantity("");
    };

    const handleEditSave = async (productId: string) => {
        const parsedPrice = parseFloat(editPrice);
        const parsedQty = parseInt(editQuantity, 10);

        if (isNaN(parsedPrice) || parsedPrice < 0) return toast.error("Invalid price");
        if (isNaN(parsedQty) || parsedQty < 0) return toast.error("Invalid quantity");

        setSaveLoading(true);
        try {
            const res = await updateProductAction(orgId, productId, {
                price: parsedPrice,
                in_stock_quantity: parsedQty
            });

            if (res.status === 200) {
                toast.success(res.message);
                setEditingId(null);
                // Optimistic UI update
                setProducts(products.map(p => p.id === productId ? { ...p, price: parsedPrice, in_stock_quantity: parsedQty } : p));
            } else {
                toast.error(res.message);
            }
        } catch {
            toast.error("An error occurred while updating the product");
        } finally {
            setSaveLoading(false);
        }
    };

    const getStockBadge = (quantity: number) => {
        if (quantity < 10) return <Badge variant="destructive" className="ml-2">Low</Badge>;
        if (quantity <= 30) return <Badge variant="outline" className="ml-2 bg-yellow-500/10 text-yellow-600 border-yellow-500/20">Moderate</Badge>;
        return <Badge variant="outline" className="ml-2 bg-green-500/10 text-green-600 border-green-500/20">High</Badge>;
    };

    const filteredProducts = products.filter(product => {
        if (stockFilter === "all") return true;
        if (stockFilter === "low") return product.in_stock_quantity < 10;
        if (stockFilter === "moderate") return product.in_stock_quantity >= 10 && product.in_stock_quantity <= 30;
        if (stockFilter === "high") return product.in_stock_quantity > 30;
        return true;
    });

    const columns: ColumnDef<Product>[] = [
        {
            accessorKey: "name",
            header: "Product Name",
            cell: ({ row }) => <div className="font-medium">{row.getValue("name")}</div>
        },
        {
            accessorKey: "price",
            header: () => <div className="text-right">Price</div>,
            cell: ({ row }) => {
                const product = row.original;
                const isEditing = editingId === product.id;

                if (isEditing) {
                    return (
                        <div className="flex justify-end">
                            <NumberStepper
                                value={editPrice}
                                onChange={setEditPrice}
                                min={0}
                                step={1}
                                allowDecimal
                                ariaLabel="price"
                                inputWidthClassName="w-16"
                                onEnter={() => handleEditSave(product.id)}
                                onEscape={handleEditCancel}
                            />
                        </div>
                    );
                }

                const amount = parseFloat(row.getValue("price"));
                const formatted = new Intl.NumberFormat("en-US", {
                    style: "currency",
                    currency: "USD",
                }).format(amount);
                return <div className="text-right">{formatted}</div>;
            }
        },
        {
            accessorKey: "in_stock_quantity",
            header: () => <div className="text-right">In Stock</div>,
            cell: ({ row }) => {
                const product = row.original;
                const isEditing = editingId === product.id;
                const quantity = row.getValue("in_stock_quantity") as number;

                if (isEditing) {
                    return (
                        <div className="flex justify-end items-center">
                            <NumberStepper
                                value={editQuantity}
                                onChange={setEditQuantity}
                                min={0}
                                step={1}
                                ariaLabel="quantity"
                                inputWidthClassName="w-12"
                                onEnter={() => handleEditSave(product.id)}
                                onEscape={handleEditCancel}
                            />
                        </div>
                    );
                }

                return (
                    <div className="text-right flex items-center justify-end">
                        <span>{quantity}</span>
                        {getStockBadge(quantity)}
                    </div>
                );
            }
        },
        {
            id: "actions",
            cell: ({ row }) => {
                const product = row.original;
                const isEditing = editingId === product.id;

                if (isEditing) {
                    return (
                        <div className="text-right flex items-center justify-end gap-1">
                            <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-green-600 hover:text-green-700 hover:bg-green-500/10"
                                onClick={() => handleEditSave(product.id)}
                                disabled={saveLoading}
                            >
                                {saveLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                            </Button>
                            <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                                onClick={handleEditCancel}
                                disabled={saveLoading}
                            >
                                <X className="h-4 w-4" />
                            </Button>
                        </div>
                    );
                }

                return (
                    <div className="text-right opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-end gap-1">
                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-primary hover:bg-primary/10"
                            onClick={() => handleEditStart(product)}
                        >
                            <Edit2 className="h-4 w-4" />
                        </Button>
                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                            onClick={() => confirmDelete(product)}
                        >
                            <Trash2 className="h-4 w-4" />
                        </Button>
                    </div>
                );
            }
        }
    ];

    return (
        <div className="space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                    <h1 className="text-3xl font-bold">Products</h1>
                    <p className="text-muted-foreground">Manage your business inventory and pricing.</p>
                </div>

                <div className="flex gap-2">
                    <input
                        type="file"
                        accept=".csv"
                        className="hidden"
                        ref={fileInputRef}
                        onChange={handleFileUpload}
                    />
                    <Button variant="outline" onClick={() => fileInputRef.current?.click()} disabled={importLoading}>
                        {importLoading ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <Upload className="h-4 w-4 mr-1.5" />}
                        Import CSV
                    </Button>

                    <Dialog open={addModalOpen} onOpenChange={setAddModalOpen}>
                        <Button onClick={() => setAddModalOpen(true)}>
                            <Plus className="h-4 w-4 mr-1.5" />
                            Add Product
                        </Button>
                        <DialogContent className="sm:max-w-md">
                            <DialogHeader>
                                <DialogTitle>Add New Product</DialogTitle>
                                <DialogDescription>
                                    Enter the details for the new product.
                                </DialogDescription>
                            </DialogHeader>
                            <form onSubmit={handleAddProduct} className="space-y-4 py-4">
                                <div className="space-y-2">
                                    <Label>Product Name</Label>
                                    <Input
                                        placeholder="e.g. Paracetamol 500mg"
                                        value={name}
                                        onChange={(e) => setName(e.target.value)}
                                        required
                                    />
                                </div>
                                <div className="grid grid-cols-2 gap-4">
                                    <div className="space-y-2">
                                        <Label>Price</Label>
                                        <Input
                                            type="number"
                                            min="0"
                                            step="0.01"
                                            placeholder="0.00"
                                            value={price}
                                            onChange={(e) => setPrice(e.target.value)}
                                            required
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label>Quantity</Label>
                                        <Input
                                            type="number"
                                            min="0"
                                            placeholder="0"
                                            value={quantity}
                                            onChange={(e) => setQuantity(e.target.value)}
                                            required
                                        />
                                    </div>
                                </div>
                                <DialogFooter className="mt-6">
                                    <DialogClose asChild>
                                        <Button type="button" variant="outline" disabled={loading}>Cancel</Button>
                                    </DialogClose>
                                    <Button type="submit" disabled={loading}>
                                        {loading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                                        Save Product
                                    </Button>
                                </DialogFooter>
                            </form>
                        </DialogContent>
                    </Dialog>
                </div>
            </div>

            <div className="mt-4">
                {/* 
                    Inject the group class into TableRow by modifying data-table.tsx via CSS,
                    or just wrap the DataTable. Wait, group-hover works if the row has 'group'.
                    data-table.tsx renders TableRow. So we need to add 'group' to TableRow there.
                    I will update data-table.tsx to include className="group". 
                */}
                <DataTable columns={columns} data={filteredProducts} searchKey="name">
                    <div className="ml-4 flex items-center">
                        <Select value={stockFilter} onValueChange={setStockFilter}>
                            <SelectTrigger className="w-[180px] h-9">
                                <SelectValue placeholder="Filter by Stock" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">All Stock</SelectItem>
                                <SelectItem value="low">Low Stock (&lt; 10)</SelectItem>
                                <SelectItem value="moderate">Moderate Stock (10-30)</SelectItem>
                                <SelectItem value="high">High Stock (&gt; 30)</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                </DataTable>
            </div>

            {/* Delete Confirmation Dialog */}
            <Dialog open={deleteModalOpen} onOpenChange={setDeleteModalOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Delete Product</DialogTitle>
                        <DialogDescription>
                            Are you sure you want to delete <span className="font-semibold text-foreground">{productToDelete?.name}</span>? This action cannot be undone.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <DialogClose asChild>
                            <Button variant="outline" disabled={loading}>Cancel</Button>
                        </DialogClose>
                        <Button
                            variant="destructive"
                            onClick={handleDeleteProduct}
                            disabled={loading}
                        >
                            {loading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                            Delete Product
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}