import { describe, it, expect } from "vitest";
import { friendlyError } from "@/lib/errors";

describe("friendlyError", () => {
  it("maps PGRST116 to not found rather than session expired", () => {
    expect(friendlyError("PGRST116")).toBe("The requested record was not found.");
    expect(friendlyError("JSON object requested, multiple (or no) rows returned: PGRST116")).toBe(
      "The requested record was not found.",
    );
  });

  it("maps PGRST301 and JWT expiration to session expired", () => {
    expect(friendlyError("PGRST301")).toBe("Your session has expired. Please sign in again.");
    expect(friendlyError("JWT expired")).toBe("Your session has expired. Please sign in again.");
  });

  it("distinguishes FK delete-restrict errors from missing-parent FK errors", () => {
    expect(
      friendlyError(
        'update or delete on table "drivers" violates foreign key constraint "orders_driver_fkey" on table "orders": Key (id)=(123) is still referenced from table "orders".',
      ),
    ).toBe("This record cannot be deleted because it is still referenced by other records.");

    expect(
      friendlyError(
        'insert or update on table "orders" violates foreign key constraint "orders_business_id_fkey"',
      ),
    ).toBe("This action references a record that no longer exists.");
  });

  it("maps RLS, duplicate key, and unknown errors safely", () => {
    expect(friendlyError("42501")).toBe("You don't have permission to do that.");
    expect(friendlyError("23505")).toBe("That name is already taken. Please choose another.");
    expect(friendlyError("relation public.secret_table does not exist")).toBe(
      "Something went wrong. Please try again.",
    );
    expect(friendlyError(null)).toBe("Something went wrong. Please try again.");
  });
});
