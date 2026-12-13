import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { SignJWT } from "jose";
import { signDriverToken, verifyDriverToken } from "../driver-jwt";

describe("driver-jwt", () => {
  const originalSecret = process.env.DRIVER_JWT_SECRET;
  const TEST_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef";

  beforeEach(() => {
    process.env.DRIVER_JWT_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    if (originalSecret === undefined) {
      delete process.env.DRIVER_JWT_SECRET;
    } else {
      process.env.DRIVER_JWT_SECRET = originalSecret;
    }
  });

  it("signs and verifies a valid driver payload including tokenVersion", async () => {
    const token = await signDriverToken({
      driverId: "drv-1",
      businessId: "biz-1",
      name: "Ali",
      tokenVersion: 3,
    });
    const decoded = await verifyDriverToken(`Bearer ${token}`);
    expect(decoded).toEqual({
      driverId: "drv-1",
      businessId: "biz-1",
      name: "Ali",
      tokenVersion: 3,
    });
  });

  it("rejects tokens signed with a non-HS256 algorithm (algorithm pinning)", async () => {
    const key = new TextEncoder().encode(TEST_SECRET);
    const token = await new SignJWT({
      driverId: "drv-1",
      businessId: "biz-1",
      name: "Ali",
    })
      .setProtectedHeader({ alg: "HS512" })
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(key);

    expect(await verifyDriverToken(`Bearer ${token}`)).toBeNull();
  });

  it("rejects tokens with missing or non-string required claims", async () => {
    const key = new TextEncoder().encode(TEST_SECRET);
    const missingClaim = await new SignJWT({
      driverId: "drv-1",
      businessId: 12345,
      name: "",
    })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(key);

    expect(await verifyDriverToken(`Bearer ${missingClaim}`)).toBeNull();
  });

  it("rejects malformed or missing Authorization headers", async () => {
    expect(await verifyDriverToken(null)).toBeNull();
    expect(await verifyDriverToken("Basic abc")).toBeNull();
    expect(await verifyDriverToken("Bearer not-a-jwt")).toBeNull();
  });
});
