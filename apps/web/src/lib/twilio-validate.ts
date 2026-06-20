import { NextRequest, NextResponse } from 'next/server';

/**
 * Validates that an incoming request is from Twilio.
 *
 * Uses HMAC-SHA1 signature validation. In local development,
 * set SKIP_TWILIO_VALIDATION=true to bypass (never in production).
 *
 * @returns null if valid, NextResponse with 403 if invalid
 */
export async function validateTwilioRequest(
  request: NextRequest,
  body: Record<string, string>,
): Promise<NextResponse | null> {
  // Allow bypass in local development
  if (process.env.SKIP_TWILIO_VALIDATION === 'true') {
    console.warn('[Twilio] Signature validation SKIPPED (dev mode)');
    return null;
  }

  const authToken = process.env.TWILIO_AUTH_TOKEN;
  if (!authToken) {
    console.error('[Twilio] TWILIO_AUTH_TOKEN not set — cannot validate signature');
    return new NextResponse('Service misconfigured', { status: 500 });
  }

  // Reconstruct the full URL Twilio used
  const webhookUrl = process.env.TWILIO_WEBHOOK_URL || request.url;
  const twilioSignature = request.headers.get('X-Twilio-Signature') || '';

  // Dynamic import twilio to avoid bundling issues
  const twilio = await import('twilio');
  const isValid = twilio.validateRequest(authToken, twilioSignature, webhookUrl, body);

  if (!isValid) {
    console.error('[Twilio] Invalid signature — rejecting request', {
      webhookUrl,
      hasSignature: !!twilioSignature,
    });
    return new NextResponse('Forbidden', { status: 403 });
  }

  return null; // Valid request
}
