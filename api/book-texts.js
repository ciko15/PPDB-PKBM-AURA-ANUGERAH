// Vercel Serverless Function: Daftar manifest cache teks buku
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

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ status: 'ERROR', message: 'Method Not Allowed' });
  }
  try {
    const sb = supabaseConfig();
    if (sb) {
      const endpoint = `${sb.baseUrl}/rest/v1/book_texts?select=book_id,nama,display_nama,jenjang,display_jenjang,mapel,display_mapel,display_kelas,total_hal,total_pages,text_pages,meaningful_chars,has_text,ocr_applied,ocr_pages,extracted_at&order=nama.asc`;
      const r = await fetch(endpoint, { headers: sb.headers });
      const data = await r.json();
      if (!r.ok) return res.status(r.status).json({ status: 'ERROR', message: data.message || 'Gagal mengambil manifest' });
      const mapped = (Array.isArray(data) ? data : []).map(row => ({
        bookId: row.book_id,
        nama: row.nama,
        displayNama: row.display_nama || '',
        jenjang: row.jenjang,
        displayJenjang: row.display_jenjang || '',
        mapel: row.mapel,
        displayMapel: row.display_mapel || '',
        displayKelas: row.display_kelas || '',
        totalHal: row.total_hal,
        totalPages: row.total_pages,
        textPages: row.text_pages,
        meaningfulChars: row.meaningful_chars || 0,
        hasText: row.has_text,
        ocrApplied: Boolean(row.ocr_applied),
        ocrPages: row.ocr_pages || [],
        extractedAt: row.extracted_at
      }));
      return res.status(200).json({ status: 'SUCCESS', data: mapped });
    }

    const manifestPath = path.join(process.cwd(), 'server', 'data', 'book_texts', 'manifest.json');
    if (!fs.existsSync(manifestPath)) return res.status(200).json({ status: 'SUCCESS', data: [] });
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    return res.status(200).json({ status: 'SUCCESS', data: Array.isArray(manifest) ? manifest : [] });
  } catch (err) {
    return res.status(500).json({ status: 'ERROR', message: err.message });
  }
}
