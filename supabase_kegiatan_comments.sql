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
