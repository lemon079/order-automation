import { SignJWT, jwtVerify } from "jose";

/**
 * Driver tokens are the only credential guarding the service-role-backed
 * /api/driver/* endpoints, so the signing key must be dedicated (never reused
 * DB key material) and must never fall back to a shipped default — a known
 * secret would let anyone forge a token for any driver in any business.
 *
 * Resolved lazily: reading it at module load would break `next build`, which
 * imports route modules without the runtime environment.
 */
let cachedSecret: { raw: string; encoded: Uint8Array } | null = null;

function getJwtSecret(): Uint8Array {
  const secret = process.env.DRIVER_JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error(
      "DRIVER_JWT_SECRET is missing or too short (min 32 chars). " +
        "Generate one with: openssl rand -base64 48",
    );
  }

  if (cachedSecret && cachedSecret.raw === secret) {
    return cachedSecret.encoded;
  }

  const encoded = new TextEncoder().encode(secret);
  cachedSecret = { raw: secret, encoded };
  return encoded;
}

export interface DriverJWTPayload {
  driverId: string;
  businessId: string;
  name: string;
  tokenVersion?: number;
}

/**
 * Sign a driver JWT token containing the driver metadata.
 */
export async function signDriverToken(payload: DriverJWTPayload): Promise<string> {
  return await new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d") // Driver logins are valid for 30 days
    .sign(getJwtSecret());
}

/**
 * Verify a driver JWT token from the Authorization header.
 * Returns the decoded payload or null if invalid/expired.
 */
export async function verifyDriverToken(authHeader: string | null): Promise<DriverJWTPayload | null> {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }

  const token = authHeader.substring(7);

  try {
    const { payload } = await jwtVerify(token, getJwtSecret(), {
      algorithms: ["HS256"],
    });

    const { driverId, businessId, name, tokenVersion } = payload;

    if (
      typeof driverId !== "string" ||
      driverId.length === 0 ||
      typeof businessId !== "string" ||
      businessId.length === 0 ||
      typeof name !== "string" ||
      name.length === 0
    ) {
      return null;
    }

    if (
      tokenVersion !== undefined &&
      (typeof tokenVersion !== "number" ||
        !Number.isInteger(tokenVersion) ||
        tokenVersion < 0)
    ) {
      return null;
    }

    return tokenVersion !== undefined
      ? { driverId, businessId, name, tokenVersion }
      : { driverId, businessId, name };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn("[Driver JWT Verification] Failed:", message);
    return null;
  }
}
