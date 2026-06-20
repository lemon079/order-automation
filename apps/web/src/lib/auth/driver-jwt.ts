import { SignJWT, jwtVerify } from "jose";

const JWT_SECRET_STRING =
  process.env.JWT_SECRET ||
  process.env.SUPABASE_SERVICE_KEY ||
  "default-secret-driver-key-123456789";

const JWT_SECRET = new TextEncoder().encode(JWT_SECRET_STRING);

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
    .sign(JWT_SECRET);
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
    const { payload } = await jwtVerify(token, JWT_SECRET);
    return {
      driverId: payload.driverId as string,
      businessId: payload.businessId as string,
      name: payload.name as string,
    };
  } catch (error) {
    console.error("[Driver JWT Verification] Error:", error);
    return null;
  }
}
