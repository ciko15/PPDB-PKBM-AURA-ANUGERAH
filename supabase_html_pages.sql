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
