// Vercel Serverless Function: Simpan riwayat baca + akumulasi jam belajar siswa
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

function writeLocal(list) {
  try {
    const p = localFile();
    const dir = path.dirname(p);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(p, JSON.stringify(list || [], null, 2), 'utf8');
  } catch (e) { }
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
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ status: 'ERROR', message: 'Method Not Allowed' });
  }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const {
      user_id, userId, book_id, bookId, last_page, lastPage, total_pages, totalPages,
      book_title, bookTitle, cover, addedMinutes, studyMinutes, added_seconds, durationSeconds
    } = body;
    const finalUserId = String(user_id || userId || 'guest').trim();
    const finalBookId = String(book_id || bookId || '').trim();
    const finalPage = parseInt(last_page || lastPage || 1, 10) || 1;
    const finalTotal = parseInt(total_pages || totalPages || 28, 10) || 28;
    const finalTitle = book_title || bookTitle || '';
    if (!finalBookId) return res.status(400).json({ status: 'ERROR', message: 'book_id wajib diisi' });

    const rawSeconds = parseInt(added_seconds !== undefined ? added_seconds : (durationSeconds || 0), 10) || 0;
    let addMinutes = parseInt(addedMinutes !== undefined ? addedMinutes : (studyMinutes || 0), 10) || 0;
    if (addMinutes < 0) addMinutes = 0;
    if (addMinutes === 0 && rawSeconds > 0) addMinutes = Math.ceil(rawSeconds / 60);
    const addSeconds = rawSeconds > 0 ? Math.max(0, rawSeconds) : (addMinutes > 0 ? addMinutes * 60 : 0);
    const nowIso = new Date().toISOString();
    const sb = supabaseConfig();

    if (sb) {
      const findEndpoint = `${sb.baseUrl}/rest/v1/reading_histories?select=*&user_id=eq.${encodeURIComponent(finalUserId)}&book_id=eq.${encodeURIComponent(finalBookId)}&limit=1`;
      const findRes = await fetch(findEndpoint, { headers: sb.headers });
      const found = await findRes.json();
      if (!findRes.ok) return res.status(findRes.status).json({ status: 'ERROR', message: found.message || 'Gagal mencari riwayat baca' });
      const existing = Array.isArray(found) && found[0] ? found[0] : null;

      if (existing) {
        const prevMinutes = parseInt(existing.study_minutes, 10) || 0;
        const prevSeconds = existing.study_seconds !== undefined && existing.study_seconds !== null
          ? (parseInt(existing.study_seconds, 10) || 0)
          : prevMinutes * 60;
        const patch = {
          last_page: finalPage,
          total_pages: finalTotal || existing.total_pages,
          book_title: finalTitle || existing.book_title || '',
          cover: cover || existing.cover || '',
          updated_at: nowIso
        };
        if (addMinutes > 0) {
          patch.study_minutes = prevMinutes + addMinutes;
          patch.last_study_at = nowIso;
        }
        if (addSeconds > 0) patch.study_seconds = prevSeconds + addSeconds;
        const patchRes = await fetch(`${sb.baseUrl}/rest/v1/reading_histories?id=eq.${encodeURIComponent(existing.id)}`, {
          method: 'PATCH',
          headers: { ...sb.headers, Prefer: 'return=representation' },
          body: JSON.stringify(patch)
        });
        const patched = await patchRes.json();
        if (!patchRes.ok) return res.status(patchRes.status).json({ status: 'ERROR', message: patched.message || 'Gagal memperbarui riwayat baca' });
        const saved = Array.isArray(patched) && patched[0] ? patched[0] : { ...existing, ...patch };
        return res.status(200).json({ status: 'SUCCESS', data: mapRow(saved) });
      }

      const payload = {
        id: 'RH-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
        user_id: finalUserId,
        book_id: finalBookId,
        last_page: finalPage,
        total_pages: finalTotal,
        book_title: finalTitle,
        cover: cover || '',
        study_minutes: addMinutes,
        study_seconds: addSeconds,
        last_study_at: addMinutes > 0 ? nowIso : null,
        created_at: nowIso,
        updated_at: nowIso
      };
      const insertRes = await fetch(`${sb.baseUrl}/rest/v1/reading_histories`, {
        method: 'POST',
        headers: { ...sb.headers, Prefer: 'return=representation' },
        body: JSON.stringify(payload)
      });
      const inserted = await insertRes.json();
      if (!insertRes.ok) return res.status(insertRes.status).json({ status: 'ERROR', message: inserted.message || 'Gagal menyimpan riwayat baca' });
      const saved = Array.isArray(inserted) && inserted[0] ? inserted[0] : payload;
      return res.status(200).json({ status: 'SUCCESS', data: mapRow(saved) });
    }

    // Fallback file lokal
    const list = readLocal();
    const idx = list.findIndex(h => String(h.user_id) === finalUserId && String(h.book_id) === finalBookId);
    let record;
    if (idx >= 0) {
      const prev = list[idx];
      const prevMinutes = parseInt(prev.study_minutes, 10) || 0;
      const prevSeconds = prev.study_seconds !== undefined ? (parseInt(prev.study_seconds, 10) || 0) : prevMinutes * 60;
      record = {
        ...prev,
        last_page: finalPage,
        total_pages: finalTotal || prev.total_pages,
        book_title: finalTitle || prev.book_title || '',
        cover: cover || prev.cover || '',
        study_minutes: prevMinutes + addMinutes,
        study_seconds: prevSeconds + addSeconds,
        last_study_at: addMinutes > 0 ? nowIso : (prev.last_study_at || null),
        updated_at: nowIso
      };
      list[idx] = record;
    } else {
      record = {
        id: 'RH-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
        user_id: finalUserId,
        book_id: finalBookId,
        last_page: finalPage,
        total_pages: finalTotal,
        book_title: finalTitle,
        cover: cover || '',
        study_minutes: addMinutes,
        study_seconds: addSeconds,
        last_study_at: addMinutes > 0 ? nowIso : null,
        created_at: nowIso,
        updated_at: nowIso
      };
      list.unshift(record);
    }
    writeLocal(list);
    return res.status(200).json({ status: 'SUCCESS', data: record });
  } catch (err) {
    return res.status(500).json({ status: 'ERROR', message: err.message });
  }
}
