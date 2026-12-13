import { describe, it, expect } from "vitest";
import { validateImportRow, type ProductImportRow } from "../product-import";

const row = (over: Partial<ProductImportRow> = {}): ProductImportRow => ({
    row: 2,
    name: "Panadol 500mg",
    price: "30",
    quantity: "200",
    ...over,
});

describe("validateImportRow", () => {
    it("accepts a well-formed row", () => {
        const r = validateImportRow(row());
        expect(r.ok).toBe(true);
        if (r.ok) {
            expect(r.value).toEqual({
                name: "Panadol 500mg",
                price: 30,
                in_stock_quantity: 200,
                metadata: {},
            });
        }
    });

    it("trims the name so the agent's exact-name lookup still matches", () => {
        const r = validateImportRow(row({ name: "  Brufen 400mg  " }));
        expect(r.ok).toBe(true);
        if (r.ok) expect(r.value.name).toBe("Brufen 400mg");
    });

    it("rejects a non-numeric price instead of sending null and failing the batch", () => {
        const r = validateImportRow(row({ price: "abc" }));
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.reason).toBe('price "abc" is not a number');
    });

    it("rejects a negative price", () => {
        const r = validateImportRow(row({ price: "-99" }));
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.reason).toContain("negative");
    });

    it("rejects a missing price rather than silently pricing at 0", () => {
        const r = validateImportRow(row({ price: "" }));
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.reason).toBe("missing a price");
    });

    it("rejects a row with no name", () => {
        const r = validateImportRow(row({ name: "   " }));
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.reason).toBe("missing a name");
    });

    it("treats a blank quantity as zero stock", () => {
        const r = validateImportRow(row({ quantity: "" }));
        expect(r.ok).toBe(true);
        if (r.ok) expect(r.value.in_stock_quantity).toBe(0);
    });

    it("rejects a non-numeric quantity", () => {
        const r = validateImportRow(row({ quantity: "many" }));
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.reason).toBe('quantity "many" is not a number');
    });

    it("floors a fractional quantity (stock is a whole-unit count)", () => {
        const r = validateImportRow(row({ quantity: "12.9" }));
        expect(r.ok).toBe(true);
        if (r.ok) expect(r.value.in_stock_quantity).toBe(12);
    });

    it("carries metadata through untouched", () => {
        const r = validateImportRow(row({ metadata: { dosage: "500mg", prescription_required: false } }));
        expect(r.ok).toBe(true);
        if (r.ok) expect(r.value.metadata).toEqual({ dosage: "500mg", prescription_required: false });
    });

    it("isolates bad rows: the good ones in a mixed batch still validate", () => {
        const batch: ProductImportRow[] = [
            row({ row: 2, name: "Panadol 500mg", price: "30" }),
            row({ row: 3, name: "Bad Price Row", price: "abc" }),
            row({ row: 4, name: "Brufen 400mg", price: "45" }),
        ];
        const outcomes = batch.map(validateImportRow);
        expect(outcomes.filter((o) => o.ok)).toHaveLength(2);
        expect(outcomes.filter((o) => !o.ok)).toHaveLength(1);
    });

    it("rejects prices and quantities exceeding Postgres 32-bit integer maximum", () => {
        const bigPrice = validateImportRow(row({ price: "2147483648" }));
        expect(bigPrice.ok).toBe(false);
        if (!bigPrice.ok) expect(bigPrice.reason).toContain("maximum");

        const bigQty = validateImportRow(row({ quantity: "2147483648" }));
        expect(bigQty.ok).toBe(false);
        if (!bigQty.ok) expect(bigQty.reason).toContain("maximum");
    });
});
