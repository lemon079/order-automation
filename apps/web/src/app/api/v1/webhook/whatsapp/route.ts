import { NextRequest, NextResponse } from 'next/server';
import twilio from 'twilio';
import { getAppGraph } from '@/lib/agent/graph';
import { HumanMessage } from '@langchain/core/messages';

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

async function processWhatsAppMessage(from: string, body: string) {
  try {
    // Assuming 'from' looks like 'whatsapp:+1234567890'
    // For business_id, we would theoretically look up the 'To' number in our DB.
    // For this boilerplate, we'll hardcode or fetch a default business_id if needed, 
    // but the tools need it. Let's pass a placeholder or get it.
    const businessId = 'b0b741fb-995b-4375-8eb0-fbef6f731c3c'; // Replace with actual lookup
    
    console.log(`Processing message from ${from} for business ${businessId}...`);
    
    const config = { configurable: { thread_id: from, business_id: businessId } };
    
    // Inject the business_id into the prompt or let the tools pull from config if we passed it in state,
    // but our tools explicitly expect `business_id` in the schema.
    // The LLM will need to know it, so we can pass it via a system message if needed, 
    // or we can wrap the tools. For now, the LLM might hallucinate it, so we should 
    // probably inject it into the conversation or modify the tools.
    // To keep it simple, we just pass the user's message.
    const input = [
      new HumanMessage({
        content: `[System Context: The business_id you must use for all tool calls is ${businessId}. The user phone is ${from}] User says: ${body}`
      })
    ];

    const appGraph = getAppGraph();
    const result = await appGraph.invoke({ messages: input }, config);
    
    const finalMessage = result.messages[result.messages.length - 1];
    
    // Send response via Twilio REST API
    await getTwilioClient().messages.create({
      body: finalMessage.content as string,
      from: process.env.TWILIO_WHATSAPP_NUMBER, // e.g. 'whatsapp:+14155238886'
      to: from
    });
    
    console.log(`Successfully replied to ${from}`);
  } catch (err) {
    console.error('Error processing background task:', err);
  }
}

// Webhook handler for Phase 2
export async function POST(req: NextRequest) {
  try {
    // Validate Twilio Request
    const authToken = process.env.TWILIO_AUTH_TOKEN || '';
    const twilioSignature = req.headers.get('x-twilio-signature');
    const url = req.url; // Ensure this matches exactly what Twilio sees (e.g. including ngrok/https)

    // Twilio sends urlencoded form data
    const textData = await req.text();
    const params = new URLSearchParams(textData);
    const paramsObject: Record<string, string> = {};
    for (const [key, value] of params.entries()) {
      paramsObject[key] = value;
    }

    if (process.env.NODE_ENV === 'production') {
      const isValid = twilio.validateRequest(
        authToken,
        twilioSignature || '',
        url,
        paramsObject
      );
      if (!isValid) {
        return NextResponse.json({ error: 'Invalid Twilio Signature' }, { status: 403 });
      }
    }

    const from = paramsObject.From;
    const body = paramsObject.Body;

    console.log(`Received WhatsApp message from ${from}: ${body}`);

    // Fire background task (do not await)
    void processWhatsAppMessage(from, body);

    // Return empty 200 OK immediately to satisfy Twilio's 15s timeout
    return new NextResponse('', {
      status: 200,
      headers: { 'Content-Type': 'text/plain' }
    });
  } catch (error) {
    console.error('Error handling webhook:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
