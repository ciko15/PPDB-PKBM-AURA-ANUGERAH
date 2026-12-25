-- Jalankan SQL ini di Supabase SQL Editor (untuk deploy Vercel)
-- Riwayat & cache pertanyaan Copilot lintas semua pengguna.
CREATE TABLE IF NOT EXISTS public.copilot_questions (
  id text PRIMARY KEY,
  question text NOT NULL,
  normalized_question text NOT NULL,
  scope_key text NOT NULL DEFAULT 'all',
  book_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  answer text NOT NULL,
  sources jsonb NOT NULL DEFAULT '[]'::jsonb,
  suggestions jsonb NOT NULL DEFAULT '[]'::jsonb,
  keywords jsonb NOT NULL DEFAULT '[]'::jsonb,
  ask_count integer NOT NULL DEFAULT 1,
  engine_version text NOT NULL DEFAULT '',
  last_user_id text NOT NULL DEFAULT '',
  last_user_name text NOT NULL DEFAULT '',
  last_user_role text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_copilot_questions_norm_scope
  ON public.copilot_questions (normalized_question, scope_key);

CREATE INDEX IF NOT EXISTS idx_copilot_questions_updated_at
  ON public.copilot_questions (updated_at DESC);

-- Migrasi untuk tabel yang sudah pernah dibuat sebelumnya
ALTER TABLE public.copilot_questions ADD COLUMN IF NOT EXISTS engine_version text NOT NULL DEFAULT '';
