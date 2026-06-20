-- ============================================================
-- Call Transcripts (WhatsApp + Voice conversations)
-- ============================================================

CREATE TABLE IF NOT EXISTS call_transcripts (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  call_sid          TEXT,                              -- Twilio MessageSid or CallSid
  recording_sid     TEXT,
  audio_url         TEXT,
  transcript        TEXT        NOT NULL DEFAULT '',
  customer_phone    TEXT        NOT NULL,
  processed         BOOLEAN     NOT NULL DEFAULT FALSE,
  awaiting_response BOOLEAN     NOT NULL DEFAULT FALSE,
  business_id       UUID        REFERENCES businesses(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_call_transcripts_phone       ON call_transcripts(customer_phone);
CREATE INDEX IF NOT EXISTS idx_call_transcripts_processed   ON call_transcripts(processed);
CREATE INDEX IF NOT EXISTS idx_call_transcripts_awaiting    ON call_transcripts(awaiting_response);
CREATE INDEX IF NOT EXISTS idx_call_transcripts_business_id ON call_transcripts(business_id);

ALTER TABLE call_transcripts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "authenticated_read_transcripts" ON call_transcripts
  FOR SELECT TO authenticated USING (TRUE);  -- service role bypasses; webhook uses service role

-- ============================================================
-- Order Drafts (AI-extracted pending orders)
-- ============================================================

CREATE TABLE IF NOT EXISTS order_drafts (
  id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  call_transcript_id  UUID        REFERENCES call_transcripts(id) ON DELETE SET NULL,
  customer_name       TEXT,
  customer_phone      TEXT        NOT NULL,
  pickup_address      TEXT,
  dropoff_address     TEXT,
  items               JSONB       NOT NULL DEFAULT '[]',
  special_instructions TEXT,
  confidence_score    NUMERIC     NOT NULL DEFAULT 0,
  status              TEXT        NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending', 'pending_review', 'approved', 'rejected')),
  is_valid            BOOLEAN     NOT NULL DEFAULT TRUE,
  validation_issues   JSONB       NOT NULL DEFAULT '[]',
  priority            TEXT        NOT NULL DEFAULT 'normal'
                        CHECK (priority IN ('urgent', 'normal', 'low')),
  validation_summary  TEXT,
  business_id         UUID        REFERENCES businesses(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_drafts_status      ON order_drafts(status);
CREATE INDEX IF NOT EXISTS idx_order_drafts_phone       ON order_drafts(customer_phone);
CREATE INDEX IF NOT EXISTS idx_order_drafts_business_id ON order_drafts(business_id);

ALTER TABLE order_drafts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "authenticated_read_drafts" ON order_drafts
  FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "authenticated_update_drafts" ON order_drafts
  FOR UPDATE TO authenticated USING (TRUE);

-- Trigger: auto-update updated_at on call_transcripts, order_drafts
CREATE TRIGGER call_transcripts_updated_at  BEFORE UPDATE ON call_transcripts  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER order_drafts_updated_at     BEFORE UPDATE ON order_drafts     FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
