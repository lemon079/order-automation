"use client";

import { useState, useRef } from "react";
import {
    Button, Dialog, DialogContent, DialogHeader, DialogTitle,
    DialogDescription, DialogFooter, DialogClose, Input, Label, toast,
    Badge, Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
    Switch
} from "@repo/ui";
import { Plus, Minus, Upload, Trash2, Loader2, Edit2, Check, X } from "lucide-react";
import { type ColumnDef } from "@tanstack/react-table";
import { DataTable } from "./data-table";
import {
    type Product,
    type ProductMetadata,
    createProductAction,
    deleteProductAction,
    importProductsAction,
    updateProductAction
} from "@/app/actions/products";
import { useRouter } from "next/navigation";
import Papa from "papaparse";

/**
 * Business-type-specific product attributes (stored in products.metadata JSONB).
 * A single source of truth drives BOTH the dynamic table columns and the
 * dynamic Add/Edit form inputs, so they never drift apart.
 */
type MetaFieldType = "text" | "select" | "boolean";
interface MetaFieldDef {
    key: string;
    label: string;
    type: MetaFieldType;
    options?: string[];
    placeholder?: string;
}

const META_FIELDS: Record<string, MetaFieldDef[]> = {
    restaurant: [
        { key: "category", label: "Category", type: "text", placeholder: "e.g. Main Course" },
        { key: "spice_level", label: "Spice Level", type: "select", options: ["Mild", "Medium", "Hot"] },
    ],
    pharmacy: [
        { key: "dosage", label: "Dosage", type: "text", placeholder: "e.g. 500mg" },
        { key: "prescription_required", label: "Rx Required", type: "boolean" },
    ],
};

function getMetaFields(businessType?: string | null): MetaFieldDef[] {
    if (!businessType) return [];
    return META_FIELDS[businessType.toLowerCase()] ?? [];
}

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

export default function ProductsClient({ initialProducts, orgId, businessType }: { initialProducts: Product[], orgId: string, businessType?: string | null }) {
    const router = useRouter();
    const [products, setProducts] = useState<Product[]>(initialProducts);

    // Metadata fields active for this business type (empty for unknown/other types).
    const metaFields = getMetaFields(businessType);

    // UI State
    const [loading, setLoading] = useState(false);

    // Add Modal State
    const [addModalOpen, setAddModalOpen] = useState(false);
    const [name, setName] = useState("");
    const [price, setPrice] = useState("");
    const [quantity, setQuantity] = useState("");
    // Dynamic metadata field values for the Add form (keyed by field key).
    const [metaValues, setMetaValues] = useState<Record<string, string | boolean>>({});

    const setMetaValue = (key: string, value: string | boolean) =>
        setMetaValues((prev) => ({ ...prev, [key]: value }));

    /** Pack the active metadata fields into a clean JSONB object for Supabase. */
    const packMetadata = (): ProductMetadata => {
        const packed: ProductMetadata = {};
        for (const f of metaFields) {
            const v = metaValues[f.key];
            if (f.type === "boolean") {
                packed[f.key] = Boolean(v);
            } else if (v !== undefined && String(v).trim() !== "") {
                packed[f.key] = String(v);
            }
        }
        return packed;
    };

    const resetAddForm = () => {
        setName("");
        setPrice("");
        setQuantity("");
        setMetaValues({});
    };

    // Delete Modal State
    const [deleteModalOpen, setDeleteModalOpen] = useState(false);
    const [productToDelete, setProductToDelete] = useState<Product | null>(null);

    // Import State
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [importLoading, setImportLoading] = useState(false);

    // Modal Editing State
    const [editModalOpen, setEditModalOpen] = useState(false);
    const [productToEdit, setProductToEdit] = useState<Product | null>(null);
    const [editName, setEditName] = useState("");
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editPrice, setEditPrice] = useState<string>("");
    const [editQuantity, setEditQuantity] = useState<string>("");
    const [editMetaValues, setEditMetaValues] = useState<Record<string, string | boolean>>({});
    const [saveLoading, setSaveLoading] = useState(false);

    const setEditMetaValue = (key: string, value: string | boolean) =>
        setEditMetaValues((prev) => ({ ...prev, [key]: value }));

    const packEditMetadata = (): ProductMetadata => {
        const packed: ProductMetadata = {};
        for (const f of metaFields) {
            const v = editMetaValues[f.key];
            if (f.type === "boolean") {
                packed[f.key] = Boolean(v);
            } else if (v !== undefined && String(v).trim() !== "") {
                packed[f.key] = String(v);
            }
        }
        return packed;
    };

    // Filter State
    const [stockFilter, setStockFilter] = useState<string>("all");

    const handleAddProduct = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!name.trim()) return toast.error("Please enter a product name");
        if (!price || isNaN(Number(price))) return toast.error("Please enter a valid price");
        if (!quantity || isNaN(Number(quantity))) return toast.error("Please enter a valid quantity");

        setLoading(true);
        try {
            const res = await createProductAction(orgId, name.trim(), Number(price), Number(quantity), packMetadata());
            if (res.status === 200) {
                toast.success(res.message);
                setAddModalOpen(false);
                resetAddForm();
                router.refresh();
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
                router.refresh();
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
                        router.refresh();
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
        setProductToEdit(product);
        setEditName(product.name);
        setEditingId(product.id);
        setEditPrice(product.price.toString());
        setEditQuantity(product.in_stock_quantity.toString());
        
        // Pre-populate metadata fields for editing
        const meta = (product.metadata ?? {}) as Record<string, unknown>;
        const initialMeta: Record<string, string | boolean> = {};
        for (const f of metaFields) {
            if (f.type === "boolean") {
                initialMeta[f.key] = Boolean(meta[f.key]);
            } else {
                initialMeta[f.key] = String(meta[f.key] ?? "");
            }
        }
        setEditMetaValues(initialMeta);
        setEditModalOpen(true);
    };

    const handleEditCancel = () => {
        setEditModalOpen(false);
        setProductToEdit(null);
        setEditingId(null);
        setEditPrice("");
        setEditQuantity("");
        setEditMetaValues({});
    };

    const handleEditSave = async (productId: string) => {
        const parsedPrice = parseFloat(editPrice);
        const parsedQty = parseInt(editQuantity, 10);

        if (isNaN(parsedPrice) || parsedPrice < 0) return toast.error("Invalid price");
        if (isNaN(parsedQty) || parsedQty < 0) return toast.error("Invalid quantity");

        setSaveLoading(true);
        try {
            const updatedMeta = packEditMetadata();
            const res = await updateProductAction(orgId, productId, {
                price: parsedPrice,
                in_stock_quantity: parsedQty,
                metadata: updatedMeta
            });

            if (res.status === 200) {
                toast.success(res.message);
                setEditingId(null);
                setEditModalOpen(false);
                setProductToEdit(null);
                setProducts(products.map(p => p.id === productId ? { ...p, name: editName.trim() || p.name, price: parsedPrice, in_stock_quantity: parsedQty, metadata: updatedMeta } : p));
                router.refresh();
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

    // Dynamic metadata columns generated from the active business type.
    // Gracefully renders a muted "-" when a metadata field is missing.
    const metaColumns: ColumnDef<Product>[] = metaFields.map((f) => ({
        id: `meta_${f.key}`,
        header: f.label,
        cell: ({ row }) => {
            const meta = (row.original.metadata ?? {}) as Record<string, unknown>;
            const val = meta[f.key];
            if (val === undefined || val === null || val === "") {
                return <span className="text-muted-foreground">-</span>;
            }
            if (f.type === "boolean") {
                return val
                    ? <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20">Yes</Badge>
                    : <span className="text-muted-foreground">No</span>;
            }
            return <span>{String(val)}</span>;
        },
    }));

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
                const formatted = new Intl.NumberFormat("en-PK", {
                    style: "currency",
                    currency: "PKR",
                    maximumFractionDigits: 2,
                }).format(amount);
                return <div className="text-right font-medium">{formatted}</div>;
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
        ...metaColumns,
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

                                {/* Dynamic, business-type-specific attributes → packed into metadata JSONB */}
                                {metaFields.length > 0 && (
                                    <div className="space-y-4 rounded-lg border bg-muted/30 p-3">
                                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                                            {(businessType ?? "").charAt(0).toUpperCase() + (businessType ?? "").slice(1)} details
                                        </p>
                                        {metaFields.map((f) => (
                                            <div key={f.key} className="space-y-2">
                                                <Label>{f.label}</Label>
                                                {f.type === "text" && (
                                                    <Input
                                                        placeholder={f.placeholder}
                                                        value={String(metaValues[f.key] ?? "")}
                                                        onChange={(e) => setMetaValue(f.key, e.target.value)}
                                                    />
                                                )}
                                                {f.type === "select" && (
                                                    <Select
                                                        value={String(metaValues[f.key] ?? "")}
                                                        onValueChange={(v) => setMetaValue(f.key, v)}
                                                    >
                                                        <SelectTrigger>
                                                            <SelectValue placeholder={`Select ${f.label}`} />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            {f.options?.map((o) => (
                                                                <SelectItem key={o} value={o}>{o}</SelectItem>
                                                            ))}
                                                        </SelectContent>
                                                    </Select>
                                                )}
                                                {f.type === "boolean" && (
                                                    <div className="flex items-center gap-2">
                                                        <Switch
                                                            checked={Boolean(metaValues[f.key])}
                                                            onCheckedChange={(v) => setMetaValue(f.key, v)}
                                                        />
                                                        <span className="text-sm text-muted-foreground">
                                                            {Boolean(metaValues[f.key]) ? "Yes" : "No"}
                                                        </span>
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}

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

            {/* Edit Product Dialog */}
            <Dialog open={editModalOpen} onOpenChange={setEditModalOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Edit Product</DialogTitle>
                        <DialogDescription>
                            Update product details and attributes.
                        </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={(e) => { e.preventDefault(); if (productToEdit) handleEditSave(productToEdit.id); }} className="space-y-4 py-4">
                        <div className="space-y-2">
                            <Label>Product Name</Label>
                            <Input
                                value={editName}
                                onChange={(e) => setEditName(e.target.value)}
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
                                    value={editPrice}
                                    onChange={(e) => setEditPrice(e.target.value)}
                                    required
                                />
                            </div>
                            <div className="space-y-2">
                                <Label>Quantity</Label>
                                <Input
                                    type="number"
                                    min="0"
                                    value={editQuantity}
                                    onChange={(e) => setEditQuantity(e.target.value)}
                                    required
                                />
                            </div>
                        </div>

                        {/* Dynamic Metadata Attributes */}
                        {metaFields.length > 0 && (
                            <div className="space-y-4 rounded-lg border bg-muted/30 p-3">
                                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                                    {(businessType ?? "").charAt(0).toUpperCase() + (businessType ?? "").slice(1)} details
                                </p>
                                {metaFields.map((f) => (
                                    <div key={f.key} className="space-y-2">
                                        <Label>{f.label}</Label>
                                        {f.type === "text" && (
                                            <Input
                                                placeholder={f.placeholder}
                                                value={String(editMetaValues[f.key] ?? "")}
                                                onChange={(e) => setEditMetaValue(f.key, e.target.value)}
                                            />
                                        )}
                                        {f.type === "select" && (
                                            <Select
                                                value={String(editMetaValues[f.key] ?? "")}
                                                onValueChange={(v) => setEditMetaValue(f.key, v)}
                                            >
                                                <SelectTrigger>
                                                    <SelectValue placeholder={`Select ${f.label}`} />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {f.options?.map((o) => (
                                                        <SelectItem key={o} value={o}>{o}</SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        )}
                                        {f.type === "boolean" && (
                                            <div className="flex items-center gap-2">
                                                <Switch
                                                    checked={Boolean(editMetaValues[f.key])}
                                                    onCheckedChange={(v) => setEditMetaValue(f.key, v)}
                                                />
                                                <span className="text-sm text-muted-foreground">
                                                    {Boolean(editMetaValues[f.key]) ? "Yes" : "No"}
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}

                        <DialogFooter className="mt-6">
                            <Button type="button" variant="outline" onClick={handleEditCancel} disabled={saveLoading}>
                                Cancel
                            </Button>
                            <Button type="submit" disabled={saveLoading}>
                                {saveLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                                Save Changes
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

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