-- Jalankan SQL ini di Supabase SQL Editor (untuk deploy Vercel)
-- Catatan pemakaian / sisa kuota API key Gemini per hari
CREATE TABLE IF NOT EXISTS public.copilot_ai_usage (
  id text PRIMARY KEY,
  key_id text NOT NULL,
  usage_date date NOT NULL,
  label text NOT NULL DEFAULT '',
  last4 text NOT NULL DEFAULT '',
  request_count integer NOT NULL DEFAULT 0,
  quota_exceeded boolean NOT NULL DEFAULT false,
  cooldown_until timestamptz,
  last_error text NOT NULL DEFAULT '',
  last_used_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_copilot_ai_usage_date
  ON public.copilot_ai_usage (usage_date);

ALTER TABLE public.copilot_ai_usage ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.copilot_ai_usage TO service_role;
