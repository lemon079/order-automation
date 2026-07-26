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
let cachedSecret: Uint8Array | null = null;

function getJwtSecret(): Uint8Array {
  if (cachedSecret) return cachedSecret;

  const secret = process.env.DRIVER_JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error(
      "DRIVER_JWT_SECRET is missing or too short (min 32 chars). " +
        "Generate one with: openssl rand -base64 48",
    );
  }

  cachedSecret = new TextEncoder().encode(secret);
  return cachedSecret;
}

export interface DriverJWTPayload {
  driverId: string;
  businessId: string;
  name: string;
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
    const { payload } = await jwtVerify(token, getJwtSecret());
    return {
      driverId: payload.driverId as string,
      businessId: payload.businessId as string,
      name: payload.name as string,
    };
  } catch (error: any) {
    console.warn("[Driver JWT Verification] Failed:", error.message);
    return null;
  }
}
