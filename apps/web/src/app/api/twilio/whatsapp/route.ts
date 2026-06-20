import { NextRequest, NextResponse } from "next/server";
import { createClient as createServerClient } from "@repo/shared/supabase/server";
import { executeCallIntake, ValidationIssue } from "@repo/langgraph";
import { validateTwilioRequest } from "@/lib/twilio-validate";

/**
 * POST /api/twilio/whatsapp
 *
 * Twilio webhook for incoming WhatsApp messages.
 * Flow:
 * 1. Receive message from customer
 * 2. Store in call_transcripts (using message as "transcript")
 * 3. Run AI extraction and validation
 * 4. If validation has errors (missing required info), ask follow-up questions
 * 5. If validation passes, create order draft and confirm
 */
export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();

    console.log("formData", formData);

    // Convert FormData to plain object for signature validation
    const bodyParams: Record<string, string> = {};
    formData.forEach((value, key) => {
      bodyParams[key] = value.toString();
    });

    // Validate Twilio signature — rejects forged requests
    const validationError = await validateTwilioRequest(request, bodyParams);
    if (validationError) return validationError;

    // Extract Twilio WhatsApp data
    const from = formData.get("From") as string; // e.g., "whatsapp:+923001234567"
    const to = formData.get("To") as string;
    const body = formData.get("Body") as string; // The message text
    const messageSid = formData.get("MessageSid") as string;

    console.log("[WhatsApp Webhook]", {
      from,
      to,
      messageSid,
      body: body?.substring(0, 100) + "...",
    });

    if (!body || !from) {
      return createTwiMLResponse("Sorry, I couldn't process your message.");
    }

    const supabase = await createServerClient();
    const customerPhone = extractPhone(from);

    // Intercept Driver DONE command (e.g. "DONE 42")
    const normalizedBody = body.trim().toUpperCase();
    const doneMatch = normalizedBody.match(/^DONE\s+(\d+)$/);
    if (doneMatch) {
      const orderNumber = parseInt(doneMatch[1], 10);
      console.log(`[WhatsApp Webhook] Driver DONE command intercepted for order number: ${orderNumber}`);

      // Query the order
      const { data: order, error: orderError } = await supabase
        .from("orders")
        .select("id, order_number, status, assigned_driver_id, customer_phone, customer_name")
        .eq("order_number", orderNumber)
        .maybeSingle();

      if (orderError) {
        console.error("[WhatsApp Webhook] Error fetching order for DONE command:", orderError);
        return createTwiMLResponse("An error occurred while completing the delivery.");
      }

      if (!order) {
        console.warn(`[WhatsApp Webhook] Order #${orderNumber} not found. Ignoring DONE command.`);
        return new NextResponse(`<?xml version="1.0" encoding="UTF-8"?><Response></Response>`, {
          headers: { "Content-Type": "application/xml" },
        });
      }

      // Update order status to 'delivered'
      const { error: updateOrderError } = await supabase
        .from("orders")
        .update({ status: "delivered" })
        .eq("id", order.id);

      if (updateOrderError) {
        console.error("[WhatsApp Webhook] Error marking order delivered:", updateOrderError);
        return createTwiMLResponse("Failed to update delivery status.");
      }

      // Update assignments table if a driver is assigned
      let driverName = "Driver";
      if (order.assigned_driver_id) {
        const { error: updateAssignmentError } = await supabase
          .from("assignments")
          .update({ delivered_at: new Date().toISOString() })
          .eq("order_id", order.id)
          .eq("driver_id", order.assigned_driver_id)
          .is("delivered_at", null);

        if (updateAssignmentError) {
          console.error("[WhatsApp Webhook] Error updating assignment audit log:", updateAssignmentError);
        }

        // Fetch driver's name for custom messages
        const { data: driver } = await supabase
          .from("drivers")
          .select("name")
          .eq("id", order.assigned_driver_id)
          .single();
        if (driver) {
          driverName = driver.name;
        }
      }

      // Send outbound confirmation to customer
      const accountSid = process.env.TWILIO_ACCOUNT_SID;
      const authToken = process.env.TWILIO_AUTH_TOKEN;
      const fromNumber = process.env.TWILIO_WHATSAPP_NUMBER || to;

      const customerMsg = `🎉 *Your order has been delivered!*

Hi ${order.customer_name}, driver ${driverName} has marked your order #${order.order_number} as delivered. Thank you for ordering! 🌸`;

      if (accountSid && authToken) {
        try {
          const twilioModule = await import("twilio");
          const twilioClient = (twilioModule.default || twilioModule) as any;
          const client = twilioClient(accountSid, authToken);
          await client.messages.create({
            body: customerMsg,
            from: fromNumber.startsWith("whatsapp:") ? fromNumber : `whatsapp:${fromNumber}`,
            to: `whatsapp:${order.customer_phone}`,
          });
          console.log(`[WhatsApp Webhook] Outbound customer notification sent to: ${order.customer_phone}`);
        } catch (err) {
          console.error("[WhatsApp Webhook] Failed to send outbound customer notification:", err);
        }
      } else {
        console.log(`[WhatsApp Webhook] (Twilio credentials missing) Customer Notification would be:`, customerMsg);
      }

      return createTwiMLResponse(`✅ Order #${order.order_number} marked as delivered! Thank you for the update.`);
    }

    // Lookup business by Twilio number
    const { data: business } = await supabase
      .from("businesses")
      .select("id")
      .eq("twilio_number", to)
      .single();

    const businessId = business?.id || "default-business-id";

    // Insert call transcript row for the incoming WhatsApp message
    const { data: transcript, error: insertError } = await supabase
      .from("call_transcripts")
      .insert({
        call_sid: messageSid,
        recording_sid: null,
        audio_url: null,
        transcript: body,
        customer_phone: customerPhone,
        processed: false,
        awaiting_response: false,
        business_id: businessId !== "default-business-id" ? businessId : null,
      })
      .select()
      .single();

    if (insertError) {
      console.error("[WhatsApp Webhook] Insert error:", insertError);
      return createTwiMLResponse(
        "Sorry, there was an error saving your message.",
      );
    }

    const transcriptId = transcript.id;
    console.log("[WhatsApp Webhook] Saved incoming message transcript:", transcriptId);

    // Format threadId = ${businessId}:${customerPhone}
    const threadId = `${businessId}:${customerPhone}`;

    // Run AI extraction and validation using LangGraph stateful checkpointer
    const result = await executeCallIntake(transcriptId, body, threadId, customerPhone, businessId);

    if (result.error || !result.extraction) {
      console.error("[WhatsApp Webhook] Extraction error:", result.error);

      await supabase
        .from("call_transcripts")
        .update({ processed: true })
        .eq("id", transcriptId);

      return createTwiMLResponse(
        "Thank you for your message! Our team will process your order and contact you shortly.",
      );
    }

    // Log validation results
    if (result.validation) {
      console.log("[WhatsApp Webhook] Validation:", {
        isValid: result.validation.isValid,
        priority: result.validation.priority,
        issueCount: result.validation.issues.length,
        summary: result.validation.summary,
      });
    }

    // Check if there are validation ERRORS (not just warnings)
    const errors =
      result.validation?.issues.filter((i) => i.severity === "error") || [];

    if (errors.length > 0) {
      // DON'T create order draft yet - ask follow-up questions
      console.log(
        "[WhatsApp Webhook] Missing required info, asking follow-up:",
        errors.length,
      );

      // Return the reply generated by the askClarification node in the graph
      const followUpMessage = result.reply_text || "Please provide the missing details.";

      return createTwiMLResponse(followUpMessage);
    }

    // Validation passed (or only warnings) - create order draft
    const status =
      result.extraction.confidenceScore >= 0.9 &&
      result.validation?.issues.length === 0
        ? "pending"
        : "pending_review";

    const { error: draftError } = await supabase.from("order_drafts").insert({
      call_transcript_id: transcriptId,
      customer_name: result.extraction.customerName,
      customer_phone: result.extraction.customerPhone || customerPhone,
      pickup_address: result.extraction.pickupAddress,
      dropoff_address: result.extraction.dropoffAddress,
      items: result.extraction.items,
      special_instructions: result.extraction.specialInstructions,
      confidence_score: result.extraction.confidenceScore,
      status,
      is_valid: result.validation?.isValid ?? true,
      validation_issues: result.validation?.issues ?? [],
      priority: result.validation?.priority ?? "normal",
      validation_summary: result.validation?.summary ?? null,
      business_id: businessId !== "default-business-id" ? businessId : null,
    });

    if (draftError) {
      console.error("[WhatsApp Webhook] Draft insert error:", draftError);
    }

    // Mark as processed
    await supabase
      .from("call_transcripts")
      .update({ processed: true })
      .eq("id", transcriptId);

    console.log("[WhatsApp Webhook] Created order draft from:", transcriptId);

    // Build confirmation message
    const confirmation = result.reply_text || buildConfirmation(
      result.extraction,
      result.validation?.issues || [],
    );

    return createTwiMLResponse(confirmation);
  } catch (error) {
    console.error("[WhatsApp Webhook] Error:", error);
    return createTwiMLResponse(
      "Sorry, there was an error processing your order. Please try again.",
    );
  }
}

/**
 * Extract phone number from WhatsApp ID
 */
function extractPhone(whatsappId: string): string {
  return whatsappId.replace("whatsapp:", "");
}

/**
 * Build follow-up message asking for missing required information
 */
function buildFollowUpMessage(
  errors: ValidationIssue[],
  extraction: any,
): string {
  const parts = [
    "⚠️ *We need a bit more information to process your order:*\n",
  ];

  // Add each follow-up question
  errors.forEach((error, index) => {
    parts.push(`${index + 1}. ${error.suggestedQuestion}`);
  });

  // Show what we already have
  const captured: string[] = [];
  if (extraction.customerName)
    captured.push(`✓ Name: ${extraction.customerName}`);
  if (extraction.pickupAddress)
    captured.push(`✓ Pickup: ${extraction.pickupAddress}`);
  if (extraction.dropoffAddress)
    captured.push(`✓ Delivery: ${extraction.dropoffAddress}`);

  if (captured.length > 0) {
    parts.push("\n*What we have so far:*");
    parts.push(...captured);
  }

  parts.push("\nPlease reply with the missing details. 📝");

  return parts.join("\n");
}

/**
 * Build a confirmation message from extraction
 */
function buildConfirmation(
  extraction: any,
  warnings: ValidationIssue[],
): string {
  const parts = ["✅ *Order Received!*\n"];

  if (extraction.customerName) {
    parts.push(`👤 Name: ${extraction.customerName}`);
  }
  if (extraction.pickupAddress) {
    parts.push(`📍 Pickup: ${extraction.pickupAddress}`);
  }
  if (extraction.dropoffAddress) {
    parts.push(`🏁 Delivery: ${extraction.dropoffAddress}`);
  }
  if (extraction.items && extraction.items.length > 0) {
    const itemList = extraction.items
      .map((i: any) => `  • ${i.quantity}x ${i.name}`)
      .join("\n");
    parts.push(`📦 Items:\n${itemList}`);
  }
  if (extraction.specialInstructions) {
    parts.push(`📝 Notes: ${extraction.specialInstructions}`);
  }

  // Add warnings if any
  const warningIssues = warnings.filter((w) => w.severity === "warning");
  if (warningIssues.length > 0) {
    parts.push("\n⚠️ *Please note:*");
    warningIssues.forEach((w) => {
      parts.push(`• ${w.message}`);
    });
  }

  parts.push("\nWe'll confirm your order shortly! 🚚");

  return parts.join("\n");
}

/**
 * Create TwiML response for WhatsApp
 */
function createTwiMLResponse(message: string): NextResponse {
  const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Message>${escapeXml(message)}</Message>
</Response>`;

  return new NextResponse(twiml, {
    headers: {
      "Content-Type": "application/xml",
    },
  });
}

/**
 * Escape XML special characters
 */
function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
