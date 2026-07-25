import { NextResponse } from "next/server";
import { Json } from "@repo/shared";
import { createServiceRoleClient } from "@repo/shared/supabase/server";
import { executeCallIntake } from "@repo/langgraph";

/**
 * POST /api/process-calls
 *
 * Process unprocessed call transcripts:
 * 1. Query call_transcripts where transcript IS NOT NULL AND processed = false
 * 2. Run call intake agent to extract order data
 * 3. Insert into order_drafts
 * 4. Mark call_transcripts.processed = true
 */
export async function POST(request: Request) {
  // Gate this LLM-invoking endpoint behind the cron secret (matches
  // sweep-offers) so it can't be hit anonymously to burn model spend. Set
  // CRON_SECRET in the environment to enforce it.
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && request.headers.get("Authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const supabase = createServiceRoleClient();

    // Find unprocessed transcripts
    const { data: transcripts, error: fetchError } = await supabase
      .from("call_transcripts")
      .select("*")
      .not("transcript", "is", null)
      .eq("processed", false)
      .limit(10); // Process in batches

    if (fetchError) {
      console.error("[Process Calls] Fetch error:", fetchError);
      return NextResponse.json({ error: fetchError.message }, { status: 500 });
    }

    if (!transcripts || transcripts.length === 0) {
      return NextResponse.json({
        message: "No unprocessed transcripts found",
        processed: 0,
      });
    }

    console.log(`[Process Calls] Processing ${transcripts.length} transcripts`);

    const results = [];

    for (const transcript of transcripts) {
      try {
        // Run call intake agent
        const result = await executeCallIntake(
          transcript.id,
          transcript.transcript,
          `${transcript.business_id || "no-business"}:${transcript.customer_phone}`,
          transcript.customer_phone,
          transcript.business_id || "",
        );

        if (result.error) {
          console.error(
            `[Process Calls] Agent error for ${transcript.id}:`,
            result.error,
          );
          results.push({
            id: transcript.id,
            success: false,
            error: result.error,
          });
          continue;
        }

        if (!result.extraction) {
          console.error(`[Process Calls] No extraction for ${transcript.id}`);
          results.push({
            id: transcript.id,
            success: false,
            error: "No extraction result",
          });
          continue;
        }

        // Determine status based on validation
        let status = "pending_review";
        if (result.validation) {
          if (!result.validation.isValid) {
            status = "pending_review"; // Needs human attention
          } else if (
            result.extraction.confidenceScore >= 0.9 &&
            result.validation.issues.length === 0
          ) {
            status = "pending"; // High confidence, auto-approve candidate
          }
        }

        // Log validation results
        if (result.validation) {
          console.log(`[Process Calls] Validation for ${transcript.id}:`, {
            isValid: result.validation.isValid,
            priority: result.validation.priority,
            issueCount: result.validation.issues.length,
            summary: result.validation.summary,
          });
        }

        // Insert into order_drafts with validation data
        const { error: insertError } = await supabase
          .from("order_drafts")
          .insert({
            call_transcript_id: transcript.id,
            customer_name: result.extraction.customerName || null,
            customer_phone: result.extraction.customerPhone || "",
            pickup_address: result.extraction.pickupAddress || null,
            dropoff_address: result.extraction.dropoffAddress,
            // Structured drop-off location resolved during validation (Fix 3).
            dropoff_lat: result.dropoffGeo?.lat ?? null,
            dropoff_lng: result.dropoffGeo?.lng ?? null,
            dropoff_place_id: result.dropoffGeo?.placeId ?? null,
            dropoff_source: result.dropoffGeo ? result.dropoffGeo.source : "text_only",
            dropoff_precision: result.dropoffGeo?.precision ?? null,
            items: result.extraction.items as unknown as Json,
            special_instructions: result.extraction.specialInstructions,
            confidence_score: result.extraction.confidenceScore,
            status,
            // Validation data
            is_valid: result.validation?.isValid ?? false,
            validation_issues: (result.validation?.issues ?? []) as unknown as Json,
            priority: result.validation?.priority ?? "normal",
            validation_summary: result.validation?.summary ?? null,
          });

        if (insertError) {
          console.error(
            `[Process Calls] Insert error for ${transcript.id}:`,
            insertError,
          );
          results.push({
            id: transcript.id,
            success: false,
            error: insertError.message,
          });
          continue;
        }

        // Mark as processed
        const { error: updateError } = await supabase
          .from("call_transcripts")
          .update({ processed: true })
          .eq("id", transcript.id);

        if (updateError) {
          console.error(
            `[Process Calls] Update error for ${transcript.id}:`,
            updateError,
          );
        }

        results.push({ id: transcript.id, success: true });
        console.log(`[Process Calls] Processed ${transcript.id}`);
      } catch (error) {
        console.error(
          `[Process Calls] Error processing ${transcript.id}:`,
          error,
        );
        results.push({
          id: transcript.id,
          success: false,
          error: error instanceof Error ? error.message : "Unknown error",
        });
      }
    }

    const successCount = results.filter((r) => r.success).length;

    return NextResponse.json({
      processed: successCount,
      total: transcripts.length,
      results,
    });
  } catch (error) {
    console.error("[Process Calls] Error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
