import type { ProductMetadata } from "@/app/actions/products";

/**
 * CSV import row validation.
 *
 * Lives outside the "use server" action module for two reasons: a "use server"
 * file may only export async functions, and this logic is worth unit-testing
 * directly rather than through a server action that needs an auth session.
 */

/**
 * One row as parsed from the CSV. Price and quantity stay as raw strings so the
 * server does the parsing: the client used to send `Number("abc")`, which
 * serialises to null and made Postgres reject the ENTIRE batch with a NOT NULL
 * violation — one typo meant nothing imported and no way to find the bad line.
 */
export interface ProductImportRow {
    /** 1-based line in the source file, for error reporting. */
    row: number;
    name: string;
    price: string;
    quantity: string;
    metadata?: ProductMetadata;
}

export interface ProductImportSkip {
    row: number;
    name: string;
    reason: string;
}

export interface ProductImportResult {
    status: number;
    message: string;
    imported: number;
    skipped: ProductImportSkip[];
}

export interface ValidProductRow {
    name: string;
    price: number;
    in_stock_quantity: number;
    metadata: ProductMetadata;
}

export type ValidationOutcome =
    | { ok: true; value: ValidProductRow }
    | { ok: false; reason: string };

const MAX_PG_INT = 2_147_483_647;

/** Validate one CSV row into an insertable product, or explain why it can't be. */
export function validateImportRow(r: ProductImportRow): ValidationOutcome {
    const name = String(r.name ?? "").trim();
    if (!name) return { ok: false, reason: "missing a name" };

    const rawPrice = String(r.price ?? "").trim();
    if (!rawPrice) return { ok: false, reason: "missing a price" };
    const price = Number(rawPrice);
    if (!Number.isFinite(price)) return { ok: false, reason: `price "${rawPrice}" is not a number` };
    if (price < 0) return { ok: false, reason: `price "${rawPrice}" is negative` };
    if (price > MAX_PG_INT) return { ok: false, reason: `price "${rawPrice}" exceeds maximum allowed value` };

    // Quantity is optional — a blank column means "none in stock", which is a
    // real answer. Only a non-numeric, negative, or out-of-range value is an error.
    const rawQty = String(r.quantity ?? "").trim();
    let quantity = 0;
    if (rawQty) {
        quantity = Number(rawQty);
        if (!Number.isFinite(quantity)) return { ok: false, reason: `quantity "${rawQty}" is not a number` };
        if (quantity < 0) return { ok: false, reason: `quantity "${rawQty}" is negative` };
        quantity = Math.floor(quantity);
        if (quantity > MAX_PG_INT) return { ok: false, reason: `quantity "${rawQty}" exceeds maximum allowed value` };
    }

    return { ok: true, value: { name, price, in_stock_quantity: quantity, metadata: r.metadata ?? {} } };
}
