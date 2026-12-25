// Vercel Serverless Function: Ambil riwayat baca satu buku milik user (resume halaman)
import fs from 'fs';
import path from 'path';

function supabaseConfig() {
  const url = process.env.SUPABASE_URL;
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY);
  if (!url || !key) return null;
  return {
    baseUrl: String(url).replace(/\/+$/, ''),
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      Accept: 'application/json'
    }
  };
}

function localFile() {
  return path.join(process.cwd(), 'server', 'data', 'reading_histories.json');
}

function readLocal() {
  try {
    const p = localFile();
    if (!fs.existsSync(p)) return [];
    const data = JSON.parse(fs.readFileSync(p, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch (e) { return []; }
}

function mapRow(row) {
  return {
    id: row.id,
    user_id: row.user_id,
    book_id: row.book_id,
    last_page: row.last_page,
    total_pages: row.total_pages,
    book_title: row.book_title || '',
    cover: row.cover || '',
    study_minutes: row.study_minutes || 0,
    study_seconds: row.study_seconds || 0,
    last_study_at: row.last_study_at || null,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ status: 'ERROR', message: 'Method Not Allowed' });
  }
  try {
    const userId = String(req.query?.userId || '').trim();
    const bookId = String(req.query?.bookId || '').trim();
    if (!userId || !bookId) return res.status(400).json({ status: 'ERROR', message: 'userId dan bookId wajib diisi' });
    const sb = supabaseConfig();
    if (sb) {
      const endpoint = `${sb.baseUrl}/rest/v1/reading_histories?select=*&user_id=eq.${encodeURIComponent(userId)}&book_id=eq.${encodeURIComponent(bookId)}&limit=1`;
      const r = await fetch(endpoint, { headers: sb.headers });
      const data = await r.json();
      if (!r.ok) return res.status(r.status).json({ status: 'ERROR', message: data.message || 'Gagal mengambil riwayat baca' });
      const row = Array.isArray(data) && data[0] ? data[0] : null;
      return res.status(200).json({ status: 'SUCCESS', data: row ? mapRow(row) : null });
    }
    const record = readLocal().find(h => String(h.user_id) === userId && String(h.book_id) === bookId);
    return res.status(200).json({ status: 'SUCCESS', data: record || null });
  } catch (err) {
    return res.status(500).json({ status: 'ERROR', message: err.message });
  }
}
