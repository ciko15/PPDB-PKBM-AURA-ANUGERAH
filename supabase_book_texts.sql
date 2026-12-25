-- Jalankan SQL ini di Supabase SQL Editor (jika aplikasi di-deploy ke Vercel)
-- Tabel cache teks buku untuk Tutor Belajar AI Lokal (tanpa API AI).
CREATE TABLE IF NOT EXISTS public.book_texts (
  book_id text PRIMARY KEY,
  nama text NOT NULL DEFAULT '',
  display_nama text NOT NULL DEFAULT '',
  jenjang text NOT NULL DEFAULT '',
  display_jenjang text NOT NULL DEFAULT '',
  mapel text NOT NULL DEFAULT '',
  display_mapel text NOT NULL DEFAULT '',
  display_kelas text NOT NULL DEFAULT '',
  total_hal integer NOT NULL DEFAULT 0,
  total_pages integer NOT NULL DEFAULT 0,
  text_pages integer NOT NULL DEFAULT 0,
  meaningful_chars integer NOT NULL DEFAULT 0,
  has_text boolean NOT NULL DEFAULT false,
  ocr_applied boolean NOT NULL DEFAULT false,
  ocr_pages jsonb NOT NULL DEFAULT '[]'::jsonb,
  pages jsonb NOT NULL DEFAULT '[]'::jsonb,
  source text NOT NULL DEFAULT '',
  extracted_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_book_texts_has_text ON public.book_texts (has_text);

-- Jika tabel sudah pernah dibuat sebelumnya, jalankan migrasi kolom berikut:
ALTER TABLE public.book_texts ADD COLUMN IF NOT EXISTS display_nama text NOT NULL DEFAULT '';
ALTER TABLE public.book_texts ADD COLUMN IF NOT EXISTS display_jenjang text NOT NULL DEFAULT '';
ALTER TABLE public.book_texts ADD COLUMN IF NOT EXISTS display_mapel text NOT NULL DEFAULT '';
ALTER TABLE public.book_texts ADD COLUMN IF NOT EXISTS display_kelas text NOT NULL DEFAULT '';
ALTER TABLE public.book_texts ADD COLUMN IF NOT EXISTS meaningful_chars integer NOT NULL DEFAULT 0;
ALTER TABLE public.book_texts ADD COLUMN IF NOT EXISTS ocr_applied boolean NOT NULL DEFAULT false;
ALTER TABLE public.book_texts ADD COLUMN IF NOT EXISTS ocr_pages jsonb NOT NULL DEFAULT '[]'::jsonb;
