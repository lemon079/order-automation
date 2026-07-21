import { NextRequest, NextResponse } from 'next/server';
import twilio from 'twilio';
import { getAppGraph } from '@/lib/agent/graph';
import { HumanMessage } from '@langchain/core/messages';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { canTransitionTo, type OrderStatus } from '@repo/shared';

// Created lazily so `next build` can import this route without Twilio creds.
let _twilioClient: ReturnType<typeof twilio> | null = null;
function getTwilioClient() {
  if (!_twilioClient) {
    _twilioClient = twilio(
      process.env.TWILIO_ACCOUNT_SID,
      process.env.TWILIO_AUTH_TOKEN
    );
  }
  return _twilioClient;
}

// Created lazily so `next build` can import this route without Supabase credentials.
let _supabase: SupabaseClient | null = null;
function getSupabase(): SupabaseClient {
  if (!_supabase) {
    _supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_KEY!
    );
  }
  return _supabase;
}

/** Twilio addresses are "whatsapp:+9230...". Strip the channel prefix. */
function bareNumber(addr: string): string {
  return (addr || '').replace(/^whatsapp:/i, '').trim();
}

/** Ensure an outbound address carries the whatsapp: channel prefix. */
function whatsappAddr(num: string): string {
  const n = (num || '').trim();
  return n.toLowerCase().startsWith('whatsapp:') ? n : `whatsapp:${n}`;
}

async function sendWhatsApp(to: string, body: string, from: string) {
  await getTwilioClient().messages.create({
    body,
    from: whatsappAddr(from),
    to: whatsappAddr(to),
  });
}

/**
 * Resolve which business a message was sent TO.
 *
 * Returns null when the number is not bound to a business. There is
 * deliberately no fallback: silently routing an unknown number to some default
 * business would leak one tenant's catalog and write orders into their account.
 */
async function resolveBusiness(to: string) {
  const supabase = getSupabase();
  const candidates = [to, whatsappAddr(bareNumber(to)), bareNumber(to)];

  const { data, error } = await supabase
    .from('businesses')
    .select('id, name, twilio_number')
    .in('twilio_number', candidates)
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error('[webhook] business lookup failed:', error.message);
    return null;
  }
  return data;
}

/**
 * Drivers close out deliveries by replying "DONE 44" on WhatsApp.
 * Returns true when the message was a driver command and has been handled.
 */
async function handleDriverCommand(
  from: string,
  body: string,
  business: { id: string; name: string; twilio_number: string }
): Promise<boolean> {
  const supabase = getSupabase();
  const phone = bareNumber(from);

  const { data: driver } = await supabase
    .from('drivers')
    .select('id, name, is_active')
    .eq('business_id', business.id)
    .or(`whatsapp_number.eq.${phone},phone_number.eq.${phone}`)
    .limit(1)
    .maybeSingle();

  if (!driver) return false;

  const replyFrom = process.env.TWILIO_WHATSAPP_NUMBER || business.twilio_number;
  const match = /^\s*done\s*#?\s*(\d+)\s*$/i.exec(body || '');

  if (!match) {
    await sendWhatsApp(
      from,
      `Hi ${driver.name}! To close a delivery, reply *DONE <order number>* — for example: DONE 44`,
      replyFrom
    );
    return true;
  }

  if (!driver.is_active) {
    await sendWhatsApp(from, `Your driver account is inactive. Please contact ${business.name}.`, replyFrom);
    return true;
  }

  const orderNumber = Number(match[1]);
  const { data: order } = await supabase
    .from('orders')
    .select('id, status, order_number, customer_name, customer_phone')
    .eq('business_id', business.id)
    .eq('order_number', orderNumber)
    .eq('assigned_driver_id', driver.id)
    .limit(1)
    .maybeSingle();

  if (!order) {
    await sendWhatsApp(
      from,
      `Order #${orderNumber} is not assigned to you, or does not exist. Check the number and try again.`,
      replyFrom
    );
    return true;
  }

  if (order.status === 'delivered') {
    await sendWhatsApp(from, `Order #${orderNumber} is already marked delivered. Nothing to do.`, replyFrom);
    return true;
  }

  if (!canTransitionTo(order.status as OrderStatus, 'delivered')) {
    await sendWhatsApp(
      from,
      `Order #${orderNumber} cannot be completed from its current state (${order.status}).`,
      replyFrom
    );
    return true;
  }

  const { error: updErr } = await supabase
    .from('orders')
    .update({ status: 'delivered' })
    .eq('id', order.id)
    .eq('assigned_driver_id', driver.id);

  if (updErr) {
    console.error('[webhook] failed to mark delivered:', updErr.message);
    await sendWhatsApp(from, `Could not update order #${orderNumber}. Please try again.`, replyFrom);
    return true;
  }

  const { error: asgErr } = await supabase
    .from('assignments')
    .update({ delivered_at: new Date().toISOString() })
    .eq('order_id', order.id)
    .eq('driver_id', driver.id)
    .is('delivered_at', null);

  if (asgErr) {
    console.error('[webhook] failed to stamp delivered_at:', asgErr.message);
  }

  await sendWhatsApp(from, `✅ Order #${orderNumber} marked delivered. Thank you, ${driver.name}!`, replyFrom);

  if (order.customer_phone) {
    try {
      await sendWhatsApp(
        order.customer_phone,
        `🎉 *Your order has been delivered!*\n\nHi ${order.customer_name || 'there'}, order #${orderNumber} from ${business.name} has been delivered. Thank you for ordering!`,
        replyFrom
      );
    } catch (err) {
      console.error('[webhook] customer delivery notification failed:', err);
    }
  }

  return true;
}

async function processWhatsAppMessage(from: string, body: string, to: string) {
  try {
    const business = await resolveBusiness(to);

    if (!business) {
      console.warn(
        `[webhook] No business is bound to ${to}. Set that number as the business's WhatsApp number in Settings. Message ignored.`
      );
      return;
    }

    // Drivers and customers share one inbound number, so check for a driver
    // command before handing the message to the customer ordering agent.
    if (await handleDriverCommand(from, body, business)) return;

    console.log(`Processing message from ${from} for business ${business.id}...`);

    // Scope the thread to the business as well as the customer. Keying on the
    // phone number alone meant a customer who messaged business A and then
    // business B resumed A's entire history — the agent would greet as A while
    // orders were written against B.
    const config = {
      configurable: {
        thread_id: `${business.id}:${from}`,
        business_id: business.id,
      },
    };

    const input = {
      messages: [new HumanMessage({ content: body })],
      business_id: business.id,
      customer_phone: bareNumber(from),
    };

    const appGraph = await getAppGraph();
    const result = await appGraph.invoke(input, config);

    const finalMessage = result.messages[result.messages.length - 1];

    await sendWhatsApp(
      from,
      finalMessage.content as string,
      process.env.TWILIO_WHATSAPP_NUMBER || business.twilio_number
    );

    console.log(`Successfully replied to ${from}`);
  } catch (err) {
    console.error('Error processing background task:', err);
  }
}

/**
 * The URL Twilio signed. Behind ngrok / a load balancer, request.url is the
 * internal address and the signature will never match, so allow an explicit
 * override and otherwise reconstruct from the forwarded headers.
 */
function signedUrl(req: NextRequest): string {
  if (process.env.TWILIO_WEBHOOK_URL) return process.env.TWILIO_WEBHOOK_URL;

  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  if (!host) return req.url;

  const proto = req.headers.get('x-forwarded-proto') ?? 'https';
  return `${proto}://${host}${new URL(req.url).pathname}`;
}

export async function POST(req: NextRequest) {
  try {
    const textData = await req.text();
    const params = new URLSearchParams(textData);
    const paramsObject: Record<string, string> = {};
    for (const [key, value] of params.entries()) {
      paramsObject[key] = value;
    }

    // Signature validation is always on. It previously ran only when
    // NODE_ENV === 'production', so any preview or staging deploy accepted
    // unsigned requests that drive the order agent. The only escape hatch is an
    // explicit opt-in that cannot be set in production.
    const skipValidation =
      process.env.TWILIO_SKIP_SIGNATURE_VALIDATION === 'true' &&
      process.env.NODE_ENV !== 'production';

    if (!skipValidation) {
      const authToken = process.env.TWILIO_AUTH_TOKEN;
      if (!authToken) {
        // Fail closed: an empty token would "validate" against nothing.
        console.error('[webhook] TWILIO_AUTH_TOKEN is not set; rejecting request.');
        return NextResponse.json({ error: 'Webhook not configured' }, { status: 500 });
      }

      const isValid = twilio.validateRequest(
        authToken,
        req.headers.get('x-twilio-signature') || '',
        signedUrl(req),
        paramsObject
      );

      if (!isValid) {
        return NextResponse.json({ error: 'Invalid Twilio Signature' }, { status: 403 });
      }
    }

    const from = paramsObject.From;
    const body = paramsObject.Body;
    const to = paramsObject.To;

    if (!from || !to) {
      return NextResponse.json({ error: 'Missing From/To' }, { status: 400 });
    }

    console.log(`Received WhatsApp message from ${from} to ${to}: ${body}`);

    // Fire background task (do not await)
    void processWhatsAppMessage(from, body, to);

    // Return empty 200 OK immediately to satisfy Twilio's 15s timeout
    return new NextResponse('', {
      status: 200,
      headers: { 'Content-Type': 'text/plain' },
    });
  } catch (error) {
    console.error('Error handling webhook:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
