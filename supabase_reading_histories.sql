-- Jalankan SQL ini di Supabase SQL Editor (untuk deploy Vercel)
-- Riwayat baca + akumulasi jam belajar siswa
CREATE TABLE IF NOT EXISTS public.reading_histories (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  book_id text NOT NULL,
  last_page integer NOT NULL DEFAULT 1,
  total_pages integer NOT NULL DEFAULT 0,
  book_title text NOT NULL DEFAULT '',
  cover text NOT NULL DEFAULT '',
  study_minutes integer NOT NULL DEFAULT 0,
  study_seconds integer NOT NULL DEFAULT 0,
  last_study_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_reading_histories_user_book
  ON public.reading_histories (user_id, book_id);

CREATE INDEX IF NOT EXISTS idx_reading_histories_user_updated
  ON public.reading_histories (user_id, updated_at DESC);
