import { NextRequest, NextResponse } from 'next/server';
import twilio from 'twilio';
import { getAppGraph } from '@/lib/agent/graph';
import { HumanMessage } from '@langchain/core/messages';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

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
 * Drivers and customers share one inbound number, so a message from a driver
 * must not be handed to the customer ordering agent — it would try to sell them
 * something.
 *
 * Drivers complete deliveries with the "Mark Delivered" button in the driver
 * app, not over WhatsApp; this just points them there.
 * Returns true when the sender was a driver and the message has been handled.
 */
async function handleDriverMessage(
  from: string,
  business: { id: string; name: string; twilio_number: string }
): Promise<boolean> {
  const supabase = getSupabase();
  // Strip anything that isn't a digit or '+' before interpolating into the
  // PostgREST .or() filter — otherwise a crafted `from` (possible only when the
  // signature bypass is on) could inject filter syntax.
  const phone = bareNumber(from).replace(/[^+\d]/g, '');

  const { data: driver } = await supabase
    .from('drivers')
    .select('id, name')
    .eq('business_id', business.id)
    .or(`whatsapp_number.eq.${phone},phone_number.eq.${phone}`)
    .limit(1)
    .maybeSingle();

  if (!driver) return false;

  await sendWhatsApp(
    from,
    `Hi ${driver.name}! Please use the ${business.name} driver app to view your deliveries and mark them delivered.`,
    process.env.TWILIO_WHATSAPP_NUMBER || business.twilio_number
  );

  return true;
}

/**
 * A native WhatsApp "share location" message, as Twilio delivers it: precise
 * lat/lng with no NLP parsing needed. Absent for ordinary text messages.
 */
interface LocationShare {
  lat: number;
  lng: number;
  label: string | null;
}

/**
 * An attachment (voice note, photo, …) as Twilio delivers it. WhatsApp voice
 * notes arrive as `audio/ogg; codecs=opus` with an EMPTY Body; a photo may carry
 * a caption in Body.
 */
interface InboundMedia {
  count: number;
  contentType: string | null;
}

/**
 * What to say when we cannot read an attachment. Bilingual because this reply is
 * produced outside the agent, so it cannot mirror the customer's language the
 * way agent replies do (see prompts.ts "Language").
 */
function unsupportedMediaReply(contentType: string | null): string {
  const isAudio = (contentType ?? "").startsWith("audio");
  return isAudio
    ? "Sorry, I can't listen to voice notes yet 🙏 Please type your order and I'll take it right away.\n\nMaazrat, main abhi voice note nahi sun sakta. Apna order likh kar bhej dein, main foran le leta hoon."
    : "Sorry, I can't open attachments yet 🙏 Please type your order and I'll take it right away.\n\nMaazrat, main abhi attachment nahi khol sakta. Apna order likh kar bhej dein, main foran le leta hoon.";
}

async function processWhatsAppMessage(
  from: string,
  body: string,
  to: string,
  location: LocationShare | null,
  media: InboundMedia | null = null,
) {
  try {
    const business = await resolveBusiness(to);

    if (!business) {
      console.warn(
        `[webhook] No business is bound to ${to}. Set that number as the business's WhatsApp number in Settings. Message ignored.`
      );
      return;
    }

    if (await handleDriverMessage(from, business)) return;

    // An attachment with no text would otherwise reach the agent as an empty
    // message and draw a confused reply. Answer honestly instead. A captioned
    // photo still flows through normally — the caption is a real message.
    // Transcribing voice notes is TODO 5b in docs/TODO.md.
    if (media && media.count > 0 && !body.trim() && !location) {
      console.log(
        `[webhook] Unsupported inbound media (${media.contentType ?? "unknown"}) from ${from}; replying with guidance.`
      );
      await sendWhatsApp(
        from,
        unsupportedMediaReply(media.contentType),
        process.env.TWILIO_WHATSAPP_NUMBER || business.twilio_number
      );
      return;
    }

    console.log(`Processing message from ${from} for business ${business.id}...`);

    // Scope the thread to the business as well as the customer. Keying on the
    // phone number alone meant a customer who messaged business A and then
    // business B resumed A's entire history — the agent would greet as A while
    // orders were written against B.
    const config = {
      configurable: {
        thread_id: `${business.id}:${from}`,
        business_id: business.id,
        customer_phone: bareNumber(from),
      },
    };

    // A shared location pin is authoritative: feed the coordinates straight
    // into state as a whatsapp_pin and give the agent a text cue so it knows the
    // delivery address is now settled and can move the order forward.
    const messageContent = location
      ? `[The customer shared their location via WhatsApp${location.label ? `: ${location.label}` : ""}. Use it as the confirmed delivery address.]`
      : body;

    const input = {
      messages: [new HumanMessage({ content: messageContent })],
      business_id: business.id,
      customer_phone: bareNumber(from),
      ...(location
        ? {
            delivery_lat: location.lat,
            delivery_lng: location.lng,
            delivery_source: "whatsapp_pin" as const,
            delivery_address: location.label ?? "Shared WhatsApp location",
          }
        : {}),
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

      const sig = req.headers.get('x-twilio-signature') || '';
      const urlForSig = signedUrl(req);

      const isValid = twilio.validateRequest(authToken, sig, urlForSig, paramsObject);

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

    // WhatsApp "share location" messages arrive as Latitude/Longitude params
    // (with an optional Address/Label), separate from the text Body.
    const lat = parseFloat(paramsObject.Latitude);
    const lng = parseFloat(paramsObject.Longitude);
    const location: LocationShare | null =
      Number.isFinite(lat) && Number.isFinite(lng)
        ? {
            lat,
            lng,
            label: paramsObject.Address || paramsObject.Label || null,
          }
        : null;

    // Attachments (voice notes, photos). A voice note arrives with NumMedia=1
    // and an empty Body, so without this it reached the agent as an empty
    // message. See TODO 5a/5b.
    const numMedia = Number.parseInt(paramsObject.NumMedia ?? "0", 10);
    const media =
      Number.isFinite(numMedia) && numMedia > 0
        ? { count: numMedia, contentType: paramsObject.MediaContentType0 ?? null }
        : null;

    console.log(
      `Received WhatsApp message from ${from} to ${to}: ${
        location
          ? `[location ${lat},${lng}]`
          : media
            ? `[media x${media.count} ${media.contentType ?? "unknown"}]${body ? ` + "${body}"` : ""}`
            : body
      }`,
    );

    // Fire background task (do not await)
    void processWhatsAppMessage(from, body, to, location, media);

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
