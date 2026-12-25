// Vercel Serverless Function: Komentar / Forum Tanya Jawab pada Informasi Kegiatan & Warta PKBM
// Prioritas Supabase (SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY), fallback file lokal saat dev.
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
  return path.join(process.cwd(), 'server', 'data', 'kegiatan_comments.json');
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
    fs.writeFileSync(p, JSON.stringify((list || []).slice(0, 5000), null, 2), 'utf8');
  } catch (e) { }
}

function mapRow(row) {
  return {
    id: row.id,
    kegiatanId: row.kegiatan_id,
    kegiatanJudul: row.kegiatan_judul || '',
    parentId: row.parent_id || null,
    message: row.message || '',
    userId: row.user_id || '',
    userName: row.user_name || '',
    userRole: row.user_role || '',
    createdAt: row.created_at || ''
  };
}

export default async function handler(req, res) {
  const sb = supabaseConfig();
  try {
    if (req.method === 'GET') {
      const kegiatanId = String(req.query?.kegiatanId || '').trim();
      if (sb) {
        let endpoint = `${sb.baseUrl}/rest/v1/kegiatan_comments?select=*&order=created_at.asc`;
        if (kegiatanId) endpoint += `&kegiatan_id=eq.${encodeURIComponent(kegiatanId)}`;
        const r = await fetch(endpoint, { headers: sb.headers });
        const data = await r.json();
        if (!r.ok) return res.status(r.status).json({ status: 'ERROR', message: data.message || 'Gagal mengambil komentar' });
        return res.status(200).json({ status: 'SUCCESS', data: (Array.isArray(data) ? data : []).map(mapRow) });
      }
      let list = readLocal().sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
      if (kegiatanId) list = list.filter(c => String(c.kegiatanId) === kegiatanId);
      return res.status(200).json({ status: 'SUCCESS', data: list });
    }

    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const kegiatanId = String(body.kegiatanId || '').trim();
      const message = String(body.message || '').trim().slice(0, 3000);
      if (!kegiatanId || !message) {
        return res.status(400).json({ status: 'ERROR', message: 'kegiatanId dan message wajib diisi' });
      }
      const nowIso = new Date().toISOString();
      const record = {
        id: 'KC-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
        kegiatanId,
        kegiatanJudul: String(body.kegiatanJudul || '').trim(),
        parentId: body.parentId ? String(body.parentId) : null,
        message,
        userId: String(body.userId || '').trim(),
        userName: String(body.userName || 'Pengguna').trim() || 'Pengguna',
        userRole: String(body.userRole || '').trim(),
        createdAt: nowIso
      };

      if (sb) {
        const payload = {
          id: record.id,
          kegiatan_id: record.kegiatanId,
          kegiatan_judul: record.kegiatanJudul,
          parent_id: record.parentId,
          message: record.message,
          user_id: record.userId,
          user_name: record.userName,
          user_role: record.userRole,
          created_at: nowIso
        };
        const r = await fetch(`${sb.baseUrl}/rest/v1/kegiatan_comments`, {
          method: 'POST',
          headers: { ...sb.headers, Prefer: 'return=representation' },
          body: JSON.stringify(payload)
        });
        const data = await r.json();
        if (!r.ok) return res.status(r.status).json({ status: 'ERROR', message: data.message || 'Gagal menyimpan komentar' });
        const saved = Array.isArray(data) && data[0] ? data[0] : payload;
        return res.status(200).json({ status: 'SUCCESS', data: mapRow(saved) });
      }

      const list = readLocal();
      list.push(record);
      writeLocal(list);
      return res.status(200).json({ status: 'SUCCESS', data: record });
    }

    if (req.method === 'DELETE') {
      const id = String(req.query?.id || '').trim();
      if (!id) return res.status(400).json({ status: 'ERROR', message: 'id wajib diisi' });
      if (sb) {
        // Ambil parent_id dulu lalu hapus komentar + balasan (2 langkah)
        const findRes = await fetch(`${sb.baseUrl}/rest/v1/kegiatan_comments?id=eq.${encodeURIComponent(id)}&select=id`, { headers: sb.headers });
        const found = await findRes.json();
        if (!findRes.ok) return res.status(findRes.status).json({ status: 'ERROR', message: found.message || 'Gagal mencari komentar' });
        const delRes = await fetch(`${sb.baseUrl}/rest/v1/kegiatan_comments?or=(id.eq.${encodeURIComponent(id)},parent_id.eq.${encodeURIComponent(id)})`, {
          method: 'DELETE',
          headers: { ...sb.headers, Prefer: 'return=representation' }
        });
        if (!delRes.ok) {
          let errData = {}; try { errData = await delRes.json(); } catch (e) { }
          return res.status(delRes.status).json({ status: 'ERROR', message: errData.message || 'Gagal menghapus komentar' });
        }
        return res.status(200).json({ status: 'SUCCESS', data: { id, deleted: 1 } });
      }
      const list = readLocal();
      const before = list.length;
      const filtered = list.filter(c => String(c.id) !== id && String(c.parentId || '') !== id);
      writeLocal(filtered);
      return res.status(200).json({ status: 'SUCCESS', data: { id, deleted: before - filtered.length } });
    }

    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).json({ status: 'ERROR', message: 'Method Not Allowed' });
  } catch (err) {
    return res.status(500).json({ status: 'ERROR', message: err.message });
  }
}
