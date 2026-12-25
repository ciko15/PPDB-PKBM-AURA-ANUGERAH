// Vercel Serverless Function: Ambil semua riwayat baca + jam belajar milik user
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
    if (!userId) return res.status(400).json({ status: 'ERROR', message: 'userId wajib diisi' });
    const sb = supabaseConfig();
    if (sb) {
      const endpoint = `${sb.baseUrl}/rest/v1/reading_histories?select=*&user_id=eq.${encodeURIComponent(userId)}&order=updated_at.desc`;
      const r = await fetch(endpoint, { headers: sb.headers });
      const data = await r.json();
      if (!r.ok) return res.status(r.status).json({ status: 'ERROR', message: data.message || 'Gagal mengambil riwayat baca' });
      return res.status(200).json({ status: 'SUCCESS', data: (Array.isArray(data) ? data : []).map(mapRow) });
    }
    const list = readLocal()
      .filter(h => String(h.user_id) === userId)
      .sort((a, b) => new Date(b.updated_at || 0) - new Date(a.updated_at || 0));
    return res.status(200).json({ status: 'SUCCESS', data: list });
  } catch (err) {
    return res.status(500).json({ status: 'ERROR', message: err.message });
  }
}
