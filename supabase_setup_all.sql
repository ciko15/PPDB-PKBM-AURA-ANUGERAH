-- =====================================================================
-- SETUP LENGKAP SUPABASE UNTUK SIGAP AURA / PKBM AURA ANUGERAH
-- Jalankan seluruh file ini di Supabase Dashboard -> SQL Editor -> Run
-- =====================================================================

-- 1) Teks buku / modul (cache OCR & Tutor AI)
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

-- 2) Riwayat pertanyaan Copilot semua pengguna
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

-- 3) Komentar / tanya jawab kegiatan
-- Jalankan SQL ini di Supabase SQL Editor (untuk deploy Vercel)
-- Komentar / Forum Tanya Jawab pada Informasi Kegiatan & Warta PKBM
CREATE TABLE IF NOT EXISTS public.kegiatan_comments (
  id text PRIMARY KEY,
  kegiatan_id text NOT NULL,
  kegiatan_judul text NOT NULL DEFAULT '',
  parent_id text,
  message text NOT NULL,
  user_id text NOT NULL DEFAULT '',
  user_name text NOT NULL DEFAULT '',
  user_role text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_kegiatan_comments_kegiatan_id
  ON public.kegiatan_comments (kegiatan_id);
CREATE INDEX IF NOT EXISTS idx_kegiatan_comments_parent_id
  ON public.kegiatan_comments (parent_id);
CREATE INDEX IF NOT EXISTS idx_kegiatan_comments_created_at
  ON public.kegiatan_comments (created_at);

-- 4) Riwayat baca & jam belajar siswa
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

-- 5) Halaman HTML (jika belum pernah dibuat)
-- Jalankan SQL ini di Supabase SQL Editor
CREATE TABLE IF NOT EXISTS public.html_pages (
  id text PRIMARY KEY,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  content text NOT NULL,
  is_public boolean NOT NULL DEFAULT false,
  share_token text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_html_pages_share_token ON public.html_pages (share_token);
CREATE INDEX IF NOT EXISTS idx_html_pages_is_public ON public.html_pages (is_public);

-- Keamanan: aktifkan RLS agar tabel tidak bisa diakses langsung pakai anon key.
-- API server memakai SUPABASE_SERVICE_ROLE_KEY yang melewati RLS.
ALTER TABLE public.book_texts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.copilot_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kegiatan_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reading_histories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.html_pages ENABLE ROW LEVEL SECURITY;

-- ==================== IZIN AKSES UNTUK API SERVER (WAJIB) ====================
-- Tanpa ini, API dengan service/secret key akan kena "permission denied for table ..."
GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO service_role;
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
