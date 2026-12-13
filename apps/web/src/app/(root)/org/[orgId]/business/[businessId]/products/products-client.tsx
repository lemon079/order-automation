"use client";

import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import {
    Button, Dialog, DialogContent, DialogHeader, DialogTitle,
    DialogDescription, DialogFooter, DialogClose, Input, Label, toast,
    Badge, Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
    Switch, Progress, DropdownMenu, DropdownMenuTrigger, DropdownMenuContent,
    DropdownMenuItem, DropdownMenuSeparator
} from "@repo/ui";
import { Plus, Upload, Trash2, Loader2, Edit2, ChevronDown, ChevronRight, Sparkles, MoreHorizontal, Copy } from "lucide-react";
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
import type { ProductImportRow } from "@/lib/product-import";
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
        { key: "prescription_required", label: "Prescription Required", type: "boolean" },
    ],
};

function getMetaFields(businessType?: string | null): MetaFieldDef[] {
    if (!businessType) return [];
    return META_FIELDS[businessType.toLowerCase()] ?? [];
}

function ProductExpandedDetail({ product }: { product: Product }) {
    const meta = (product.metadata ?? {}) as Record<string, unknown>;

    // Aliases
    const rawAliases = meta.aliases ?? meta.alias;
    const aliases: string[] = Array.isArray(rawAliases)
        ? rawAliases.map(String)
        : typeof rawAliases === "string" && rawAliases.trim()
        ? rawAliases.split(",").map((s) => s.trim())
        : [];

    // Modifiers / Options
    const rawMods = meta.modifiers ?? meta.options;
    const modifiers: string[] = Array.isArray(rawMods)
        ? rawMods.map(String)
        : typeof rawMods === "string" && rawMods.trim()
        ? [rawMods]
        : typeof rawMods === "object" && rawMods !== null
        ? Object.entries(rawMods).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : String(v)}`)
        : [];

    // Confidence score (0 to 100), shown only when present in metadata
    const rawConfidence = typeof meta.match_confidence === "number"
        ? meta.match_confidence
        : typeof meta.confidence === "number"
        ? meta.confidence
        : null;
    const confidence = rawConfidence !== null && Number.isFinite(rawConfidence)
        ? Math.max(0, Math.min(100, Math.round(rawConfidence)))
        : null;

    return (
        <div className="p-4 bg-muted/20 border-t border-b text-sm space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-muted">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-primary" /> AI Matching Dictionary Configuration
                </span>
                <Badge variant="outline" className="text-xs font-normal font-mono">
                    ID: {product.id.slice(0, 8)}...
                </Badge>
            </div>

            <div className={`grid grid-cols-1 ${confidence !== null ? "md:grid-cols-3" : "md:grid-cols-2"} gap-4`}>
                {/* Aliases Grid */}
                <div className="space-y-1.5">
                    <span className="text-xs font-medium text-muted-foreground">Recognized Aliases</span>
                    {aliases.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                            {aliases.map((alias, i) => (
                                <Badge key={i} variant="secondary" className="text-xs">
                                    {alias}
                                </Badge>
                            ))}
                        </div>
                    ) : (
                        <p className="text-xs text-muted-foreground italic pt-1">No aliases defined for AI matching.</p>
                    )}
                </div>

                {/* Modifiers Grid */}
                <div className="space-y-1.5">
                    <span className="text-xs font-medium text-muted-foreground">Options & Modifiers</span>
                    {modifiers.length > 0 ? (
                        <ul className="text-xs space-y-1 text-foreground pt-1">
                            {modifiers.map((mod, i) => (
                                <li key={i} className="flex items-center gap-1.5">
                                    <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                                    {mod}
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <p className="text-xs text-muted-foreground italic pt-1">No custom modifiers configured.</p>
                    )}
                </div>

                {confidence !== null && (
                    <div className="space-y-1.5">
                        <span className="text-xs font-medium text-muted-foreground">AI Match Confidence</span>
                        <div className="space-y-1 pt-1">
                            <div className="flex justify-between text-xs font-medium">
                                <span>Accuracy Rate</span>
                                <span className="text-primary font-bold">{confidence}%</span>
                            </div>
                            <Progress value={confidence} className="h-2" />
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

export default function ProductsClient({ initialProducts, orgId, businessId, businessType }: { initialProducts: Product[], orgId: string, businessId: string, businessType?: string | null }) {
    const router = useRouter();
    const [products, setProducts] = useState<Product[]>(initialProducts);

    // Adding a product calls router.refresh(), which refetches the server
    // component and hands down a new initialProducts prop. Without this sync the
    // table (driven by local state) kept showing the old list until a full
    // reload, so a just-created product appeared to vanish.
    useEffect(() => {
        setProducts(initialProducts);
    }, [initialProducts]);

    const metaFields = useMemo(() => getMetaFields(businessType), [businessType]);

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
    const [editPrice, setEditPrice] = useState<string>("");
    const [editQuantity, setEditQuantity] = useState<string>("");
    const [editMetaValues, setEditMetaValues] = useState<Record<string, string | boolean>>({});
    const [saveLoading, setSaveLoading] = useState(false);

    const setEditMetaValue = (key: string, value: string | boolean) =>
        setEditMetaValues((prev) => ({ ...prev, [key]: value }));

    const packEditMetadata = (base: Product["metadata"]): ProductMetadata => {
        const merged: Record<string, unknown> =
            base && typeof base === "object" && !Array.isArray(base)
                ? { ...(base as Record<string, unknown>) }
                : {};
        for (const f of metaFields) {
            const v = editMetaValues[f.key];
            if (f.type === "boolean") {
                merged[f.key] = Boolean(v);
            } else if (v !== undefined && String(v).trim() !== "") {
                merged[f.key] = String(v).trim();
            } else {
                delete merged[f.key];
            }
        }
        return merged as ProductMetadata;
    };

    // Filter & Expansion State
    const [stockFilter, setStockFilter] = useState<string>("all");
    const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});

    const toggleRow = useCallback((id: string) => {
        setExpandedRows((prev) => ({ ...prev, [id]: !prev[id] }));
    }, []);

    const handleAddProduct = async (e: React.FormEvent) => {
        e.preventDefault();
        const trimmedName = name.trim();
        const parsedPrice = Number(price);
        const parsedQty = Number(quantity);

        if (!trimmedName) return toast.error("Please enter a product name");
        if (price.trim() === "" || !Number.isFinite(parsedPrice) || parsedPrice < 0) {
            return toast.error("Please enter a valid non-negative price");
        }
        if (quantity.trim() === "" || !Number.isInteger(parsedQty) || parsedQty < 0) {
            return toast.error("Please enter a valid non-negative whole number quantity");
        }

        setLoading(true);
        try {
            const res = await createProductAction(orgId, businessId, trimmedName, parsedPrice, parsedQty, packMetadata());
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

    const confirmDelete = useCallback((product: Product) => {
        setProductToDelete(product);
        setDeleteModalOpen(true);
    }, []);

    const handleDeleteProduct = async () => {
        if (!productToDelete) return;
        setLoading(true);
        try {
            const res = await deleteProductAction(orgId, businessId, productToDelete.id);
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
                    // Headers: name, price, quantity (+ optional metadata columns
                    // per business type, e.g. category/spice_level or dosage/prescription_required).
                    const parsedData = results.data as Record<string, string | undefined>[];
                    // Send every row through as raw text, keeping its source line
                    // number. The server validates and reports per row, so one bad
                    // cell no longer takes the whole file down with it.
                    const parsedProducts: ProductImportRow[] = parsedData.map((row, i) => {
                        // Case-insensitive column lookup.
                        const get = (key: string) => {
                            const k = Object.keys(row).find((c) => c.toLowerCase() === key.toLowerCase());
                            return k ? row[k] : undefined;
                        };
                        // Pack any business-type metadata columns present in the CSV.
                        const metadata: ProductMetadata = {};
                        for (const f of metaFields) {
                            const raw = get(f.key);
                            if (raw === undefined || String(raw).trim() === "") continue;
                            metadata[f.key] = f.type === "boolean"
                                ? /^(true|yes|1|y)$/i.test(String(raw).trim())
                                : String(raw).trim();
                        }
                        return {
                            row: i + 2, // +1 for the header, +1 for 1-based line numbers
                            name: String(get("name") ?? ""),
                            price: String(get("price") ?? ""),
                            quantity: String(get("quantity") ?? get("in_stock_quantity") ?? get("stock") ?? ""),
                            metadata,
                        };
                    });

                    if (parsedProducts.length === 0) {
                        toast.error("No rows found in the CSV. Ensure columns 'name', 'price', and 'quantity' exist.");
                        setImportLoading(false);
                        return;
                    }

                    const res = await importProductsAction(orgId, businessId, parsedProducts);

                    // Name the offending lines rather than just failing: a 200-row
                    // catalogue with one typo should tell you which row to fix.
                    const detail = res.skipped?.length
                        ? res.skipped.slice(0, 5).map((s) => `Row ${s.row}${s.name ? ` (${s.name})` : ""}: ${s.reason}`).join("\n")
                          + (res.skipped.length > 5 ? `\n…and ${res.skipped.length - 5} more` : "")
                        : undefined;

                    if (res.status === 200) {
                        if (res.skipped?.length) {
                            toast.warning(res.message, { description: detail, duration: 10000 });
                        } else {
                            toast.success(res.message);
                        }
                        router.refresh();
                    } else {
                        toast.error(res.message, { description: detail, duration: 10000 });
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
                if (fileInputRef.current) fileInputRef.current.value = "";
            }
        });
    };

    const handleEditStart = useCallback((product: Product) => {
        setProductToEdit(product);
        setEditName(product.name);
        setEditPrice(product.price.toString());
        setEditQuantity(product.in_stock_quantity.toString());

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
    }, [metaFields]);

    const handleEditCancel = () => {
        setEditModalOpen(false);
        setProductToEdit(null);
        setEditPrice("");
        setEditQuantity("");
        setEditMetaValues({});
    };

    const handleEditSave = async (productId: string) => {
        const trimmedName = editName.trim();
        const parsedPrice = Number(editPrice);
        const parsedQty = Number(editQuantity);

        if (!trimmedName) return toast.error("Please enter a product name");
        if (editPrice.trim() === "" || !Number.isFinite(parsedPrice) || parsedPrice < 0) return toast.error("Invalid price");
        if (editQuantity.trim() === "" || !Number.isInteger(parsedQty) || parsedQty < 0) return toast.error("Invalid quantity");

        setSaveLoading(true);
        try {
            const updatedMeta = packEditMetadata(productToEdit?.metadata ?? null);
            const res = await updateProductAction(orgId, businessId, productId, {
                name: trimmedName,
                price: parsedPrice,
                in_stock_quantity: parsedQty,
                metadata: updatedMeta,
            });

            if (res.status === 200) {
                toast.success(res.message);
                setEditModalOpen(false);
                setProductToEdit(null);
                setProducts((prev) =>
                    prev.map((p) =>
                        p.id === productId
                            ? { ...p, name: trimmedName, price: parsedPrice, in_stock_quantity: parsedQty, metadata: updatedMeta }
                            : p
                    )
                );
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

    const handleDuplicateProduct = useCallback(async (product: Product) => {
        setLoading(true);
        try {
            const meta = (product.metadata ?? {}) as ProductMetadata;
            const res = await createProductAction(
                orgId,
                businessId,
                `${product.name} (Copy)`,
                product.price,
                product.in_stock_quantity,
                meta
            );
            if (res.status === 200) {
                toast.success("Product duplicated successfully");
                router.refresh();
            } else {
                toast.error(res.message);
            }
        } catch {
            toast.error("Failed to duplicate product");
        } finally {
            setLoading(false);
        }
    }, [orgId, businessId, router]);

    const renderStockBadge = (qty: number) => {
        if (qty > 10) {
            return (
                <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:border-emerald-800 font-medium">
                    In Stock ({qty})
                </Badge>
            );
        }
        if (qty > 0) {
            return (
                <Badge className="bg-amber-100 text-amber-700 hover:bg-amber-100 border-amber-200 dark:bg-amber-950 dark:text-amber-300 dark:border-amber-800 font-medium">
                    Low Stock ({qty})
                </Badge>
            );
        }
        return (
            <Badge className="bg-red-100 text-red-700 hover:bg-red-100 border-red-200 dark:bg-red-950 dark:text-red-300 dark:border-red-800 font-medium">
                Out of Stock
            </Badge>
        );
    };

    const filteredProducts = useMemo(
        () =>
            products.filter((product) => {
                if (stockFilter === "all") return true;
                if (stockFilter === "in_stock") return product.in_stock_quantity > 10;
                if (stockFilter === "low_stock") return product.in_stock_quantity >= 1 && product.in_stock_quantity <= 10;
                if (stockFilter === "out_of_stock") return product.in_stock_quantity === 0;
                return true;
            }),
        [products, stockFilter]
    );

    const bType = (businessType ?? "").toLowerCase();

    const hasRestaurantModifiers = useMemo(
        () =>
            bType === "restaurant" &&
            products.some((p) => {
                const meta = (p.metadata ?? {}) as Record<string, unknown>;
                const mods = meta.modifiers ?? meta.options;
                return Array.isArray(mods) ? mods.length > 0 : Boolean(mods);
            }),
        [bType, products]
    );

    const columns = useMemo<ColumnDef<Product>[]>(() => {
        const cols: ColumnDef<Product>[] = [
            {
                id: "expander",
                header: () => null,
                cell: ({ row }) => {
                    const isExpanded = Boolean(expandedRows[row.original.id]);
                    return (
                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-muted-foreground hover:text-foreground"
                            aria-label={isExpanded ? `Collapse details for ${row.original.name}` : `Expand details for ${row.original.name}`}
                            aria-expanded={isExpanded}
                            onClick={(e) => {
                                e.stopPropagation();
                                toggleRow(row.original.id);
                            }}
                        >
                            {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                        </Button>
                    );
                },
            },
            {
                accessorKey: "name",
                header: "Product Name",
                cell: ({ row }) => {
                    const product = row.original;
                    const meta = (product.metadata ?? {}) as Record<string, unknown>;
                    const rawAliases = meta.aliases ?? meta.alias;
                    const aliases: string[] = Array.isArray(rawAliases)
                        ? rawAliases.map(String)
                        : typeof rawAliases === "string" && rawAliases.trim()
                        ? rawAliases.split(",").map((s) => s.trim())
                        : [];

                    return (
                        <div className="space-y-1">
                            <div className="font-semibold text-foreground">{product.name}</div>
                            {aliases.length > 0 && (
                                <div className="flex flex-wrap gap-1">
                                    {aliases.map((alias, i) => (
                                        <Badge key={i} variant="secondary" className="text-[10px] px-1.5 py-0 font-normal bg-muted text-muted-foreground">
                                            {alias}
                                        </Badge>
                                    ))}
                                </div>
                            )}
                        </div>
                    );
                },
            },
            {
                accessorKey: "price",
                header: () => <div className="text-right">Price</div>,
                cell: ({ row }) => {
                    const amount = parseFloat(row.getValue("price"));
                    const formatted = new Intl.NumberFormat("en-PK", {
                        style: "currency",
                        currency: "PKR",
                        maximumFractionDigits: 2,
                    }).format(amount);

                    return <div className="text-right font-medium tabular-nums">{formatted}</div>;
                },
            },
            {
                accessorKey: "in_stock_quantity",
                header: () => <div className="text-center">Stock Status</div>,
                cell: ({ row }) => {
                    const qty = row.getValue("in_stock_quantity") as number;
                    return <div className="flex justify-center">{renderStockBadge(qty)}</div>;
                },
            },
        ];

        if (bType === "pharmacy") {
            cols.push(
                {
                    id: "dosage",
                    header: "Dosage",
                    cell: ({ row }) => {
                        const meta = (row.original.metadata ?? {}) as Record<string, unknown>;
                        const dosage = meta.dosage;
                        return dosage ? <span className="text-sm font-medium">{String(dosage)}</span> : <span className="text-muted-foreground">-</span>;
                    },
                },
                {
                    id: "rx_required",
                    header: () => <div className="text-center">Prescription Required</div>,
                    cell: ({ row }) => {
                        const meta = (row.original.metadata ?? {}) as Record<string, unknown>;
                        const rx = Boolean(meta.prescription_required);
                        return (
                            <div className="flex justify-center">
                                {rx ? (
                                    <Badge className="bg-red-100 text-red-700 hover:bg-red-100 border-red-200 dark:bg-red-950 dark:text-red-300 font-medium">
                                        Prescription
                                    </Badge>
                                ) : (
                                    <span className="text-muted-foreground text-sm">No</span>
                                )}
                            </div>
                        );
                    },
                }
            );
        } else if (bType === "restaurant") {
            cols.push(
                {
                    id: "category",
                    header: "Category",
                    cell: ({ row }) => {
                        const meta = (row.original.metadata ?? {}) as Record<string, unknown>;
                        const category = meta.category;
                        return category ? <Badge variant="outline" className="font-normal">{String(category)}</Badge> : <span className="text-muted-foreground">-</span>;
                    },
                },
                {
                    id: "spice_level",
                    header: () => <div className="text-center">Spice Level</div>,
                    cell: ({ row }) => {
                        const meta = (row.original.metadata ?? {}) as Record<string, unknown>;
                        const spiceLevel = meta.spice_level;
                        return (
                            <div className="text-center">
                                {spiceLevel ? (
                                    <Badge variant="secondary" className="font-normal">{String(spiceLevel)}</Badge>
                                ) : (
                                    <span className="text-muted-foreground text-sm">-</span>
                                )}
                            </div>
                        );
                    },
                }
            );

            if (hasRestaurantModifiers) {
                cols.push({
                    id: "modifiers",
                    header: () => <div className="text-center">Modifiers</div>,
                    cell: ({ row }) => {
                        const meta = (row.original.metadata ?? {}) as Record<string, unknown>;
                        const mods = meta.modifiers || meta.options;
                        const count = Array.isArray(mods) ? mods.length : mods ? 1 : 0;
                        return (
                            <div className="text-center">
                                {count > 0 ? (
                                    <span className="text-sm font-medium text-foreground">{count} options</span>
                                ) : (
                                    <span className="text-muted-foreground text-sm">-</span>
                                )}
                            </div>
                        );
                    },
                });
            }
        }

        cols.push({
            id: "actions",
            cell: ({ row }) => {
                const product = row.original;
                return (
                    <div className="text-right">
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8 text-muted-foreground hover:text-foreground"
                                    aria-label={`Actions for ${product.name}`}
                                >
                                    <MoreHorizontal className="h-4 w-4" />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-40">
                                <DropdownMenuItem onClick={() => handleEditStart(product)}>
                                    <Edit2 className="h-4 w-4 mr-2" /> Edit
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => handleDuplicateProduct(product)}>
                                    <Copy className="h-4 w-4 mr-2" /> Duplicate
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem onClick={() => confirmDelete(product)} className="text-destructive focus:text-destructive">
                                    <Trash2 className="h-4 w-4 mr-2" /> Delete
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </div>
                );
            },
        });

        return cols;
    }, [bType, hasRestaurantModifiers, expandedRows, toggleRow, handleEditStart, handleDuplicateProduct, confirmDelete]);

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
                <DataTable
                    columns={columns}
                    data={filteredProducts}
                    searchKey="name"
                    expandedRows={expandedRows}
                    renderExpandedRow={(product) => <ProductExpandedDetail product={product} />}
                >
                    <div className="ml-4 flex items-center">
                        <Select value={stockFilter} onValueChange={setStockFilter}>
                            <SelectTrigger className="w-[180px] h-9">
                                <SelectValue placeholder="Filter by Stock" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">All Stock</SelectItem>
                                <SelectItem value="in_stock">In Stock (&gt; 10)</SelectItem>
                                <SelectItem value="low_stock">Low Stock (1-10)</SelectItem>
                                <SelectItem value="out_of_stock">Out of Stock (0)</SelectItem>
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