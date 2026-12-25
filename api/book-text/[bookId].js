// Vercel Serverless Function: Cache teks buku untuk Tutor Belajar AI Lokal
// Prioritas: Supabase (jika SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY ada),
// fallback ke file lokal server/data/book_texts untuk development / server lokal.
import fs from 'fs';
import path from 'path';

function safeId(bookId) {
  return String(bookId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_');
}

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

function localBookTextPath(bookId) {
  return path.join(process.cwd(), 'server', 'data', 'book_texts', `${safeId(bookId)}.json`);
}

export default async function handler(req, res) {
  const bookId = String(req.query?.bookId || '').trim();
  if (!bookId) return res.status(400).json({ status: 'ERROR', message: 'bookId wajib diisi' });

  const sb = supabaseConfig();

  if (req.method === 'GET') {
    try {
      if (sb) {
        const endpoint = `${sb.baseUrl}/rest/v1/book_texts?book_id=eq.${encodeURIComponent(bookId)}&select=*`;
        const r = await fetch(endpoint, { headers: sb.headers });
        const data = await r.json();
        if (!r.ok) return res.status(r.status).json({ status: 'ERROR', message: data.message || 'Gagal mengambil book_texts' });
        const row = Array.isArray(data) && data[0] ? data[0] : null;
        const mapped = row ? {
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
          hasText: row.has_text,
          ocrApplied: Boolean(row.ocr_applied),
          ocrPages: row.ocr_pages || [],
          meaningfulChars: row.meaningful_chars || 0,
          extractedAt: row.extracted_at,
          source: row.source,
          pages: row.pages || []
        } : null;
        res.setHeader('Cache-Control', 'public, max-age=600');
        return res.status(200).json({ status: 'SUCCESS', data: mapped });
      }

      const filePath = localBookTextPath(bookId);
      if (!fs.existsSync(filePath)) return res.status(200).json({ status: 'SUCCESS', data: null });
      const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      res.setHeader('Cache-Control', 'public, max-age=600');
      return res.status(200).json({ status: 'SUCCESS', data });
    } catch (err) {
      return res.status(500).json({ status: 'ERROR', message: err.message });
    }
  }

  if (req.method === 'POST') {
    try {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const { nama, jenjang, mapel, totalHal, pages, displayNama, displayJenjang, displayMapel, displayKelas } = body;
      if (!Array.isArray(pages) || !pages.length) {
        return res.status(400).json({ status: 'ERROR', message: 'pages wajib berupa array tidak kosong' });
      }
      const cleanPages = pages.map(p => ({ page: parseInt(p.page, 10) || 1, text: String(p.text || '') }));
      const textPages = cleanPages.filter(p => p.text.trim().length > 0).length;
      const meaningfulChars = cleanPages.reduce((acc, p) => acc + p.text.trim().length, 0);
      const now = new Date().toISOString();

      if (sb) {
        const payload = {
          book_id: bookId,
          nama: nama || '',
          display_nama: displayNama || '',
          jenjang: jenjang || '',
          display_jenjang: displayJenjang || '',
          mapel: mapel || '',
          display_mapel: displayMapel || '',
          display_kelas: displayKelas || '',
          total_hal: parseInt(totalHal, 10) || cleanPages.length,
          total_pages: cleanPages.length,
          text_pages: textPages,
          meaningful_chars: meaningfulChars,
          has_text: textPages > 0,
          ocr_applied: false,
          ocr_pages: [],
          pages: cleanPages,
          source: 'browser-pdfjs',
          extracted_at: now,
          updated_at: now
        };
        const endpoint = `${sb.baseUrl}/rest/v1/book_texts`;
        const r = await fetch(endpoint, {
          method: 'POST',
          headers: { ...sb.headers, Prefer: 'resolution=merge-duplicates,return=representation' },
          body: JSON.stringify(payload)
        });
        const data = await r.json();
        if (!r.ok) return res.status(r.status).json({ status: 'ERROR', message: data.message || 'Gagal menyimpan book_texts' });
        return res.status(200).json({ status: 'SUCCESS', data: { bookId, textPages, hasText: textPages > 0 } });
      }

      // Fallback server lokal / dev yang bisa menulis file
      try {
        const dir = path.join(process.cwd(), 'server', 'data', 'book_texts');
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        const record = {
          bookId,
          nama: nama || '',
          displayNama: displayNama || '',
          jenjang: jenjang || '',
          displayJenjang: displayJenjang || '',
          mapel: mapel || '',
          displayMapel: displayMapel || '',
          displayKelas: displayKelas || '',
          totalHal: parseInt(totalHal, 10) || cleanPages.length,
          totalPages: cleanPages.length,
          textPages,
          meaningfulChars,
          hasText: textPages > 0,
          ocrApplied: false,
          ocrPages: [],
          extractedAt: now,
          source: 'browser-pdfjs',
          pages: cleanPages
        };
        fs.writeFileSync(localBookTextPath(bookId), JSON.stringify(record), 'utf8');
        return res.status(200).json({ status: 'SUCCESS', data: { bookId, textPages, hasText: textPages > 0 } });
      } catch (writeErr) {
        return res.status(503).json({ status: 'ERROR', message: 'Penyimpanan teks buku belum dikonfigurasi (set SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY).' });
      }
    } catch (err) {
      return res.status(500).json({ status: 'ERROR', message: err.message });
    }
  }

  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ status: 'ERROR', message: 'Method Not Allowed' });
}
