// Handler terpadu API Copilot & data pendukung (satu Serverless Function untuk hemat kuota Vercel)
// Dipakai oleh:
//  - api/copilot.js  (Vercel Serverless Function)
//  - server.js route app.all('/api/copilot', ...) untuk server lokal
//
// Action yang didukung (?action=...):
//  - book-texts
//  - book-text (GET/POST, ?bookId=...)
//  - copilot-history (GET/POST; ?match=1&q=...&bookIds=...&v=...)
//  - kegiatan-comments (GET/POST/DELETE; ?id=...)
//  - reading-history (POST simpan; GET ?userId=... atau ?userId=...&bookId=...)
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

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

function parseBody(req) {
  if (!req || req.body === undefined || req.body === null) return {};
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body); } catch (e) { return {}; }
  }
  return req.body;
}

function safeId(bookId) {
  return String(bookId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_');
}

function readJsonFile(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return data === null || data === undefined ? fallback : data;
  } catch (e) {
    return fallback;
  }
}

function writeJsonFile(filePath, data, maxItems) {
  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const payload = Array.isArray(data) && maxItems ? data.slice(0, maxItems) : data;
    fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf8');
    return true;
  } catch (e) {
    return false;
  }
}

// ==================== BOOK TEXTS ====================
function localBookTextPath(bookId) {
  return path.join(process.cwd(), 'server', 'data', 'book_texts', `${safeId(bookId)}.json`);
}

async function handleBookTexts(req, res) {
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
    const manifest = readJsonFile(manifestPath, []);
    return res.status(200).json({ status: 'SUCCESS', data: Array.isArray(manifest) ? manifest : [] });
  } catch (err) {
    return res.status(500).json({ status: 'ERROR', message: err.message });
  }
}

async function handleBookText(req, res, bookIdRaw) {
  const bookId = String(bookIdRaw || '').trim();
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
      const data = readJsonFile(filePath, null);
      res.setHeader('Cache-Control', 'public, max-age=600');
      return res.status(200).json({ status: 'SUCCESS', data });
    } catch (err) {
      return res.status(500).json({ status: 'ERROR', message: err.message });
    }
  }

  if (req.method === 'POST') {
    try {
      const body = parseBody(req);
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
      const ok = writeJsonFile(localBookTextPath(bookId), record);
      if (!ok) return res.status(503).json({ status: 'ERROR', message: 'Penyimpanan teks buku belum dikonfigurasi (set SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY).' });
      return res.status(200).json({ status: 'SUCCESS', data: { bookId, textPages, hasText: textPages > 0 } });
    } catch (err) {
      return res.status(500).json({ status: 'ERROR', message: err.message });
    }
  }

  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ status: 'ERROR', message: 'Method Not Allowed' });
}

// ==================== COPILOT SHARED HISTORY ====================
function localCopilotHistoryFile() {
  return path.join(process.cwd(), 'server', 'data', 'copilot_history.json');
}

function normalizeQuestion(q) {
  return String(q || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function questionTokens(q) {
  return new Set(normalizeQuestion(q).split(' ').filter(t => t.length >= 3));
}

function questionSimilarity(a, b) {
  const sa = questionTokens(a);
  const sb = questionTokens(b);
  if (!sa.size || !sb.size) return 0;
  let overlap = 0;
  sa.forEach(t => { if (sb.has(t)) overlap++; });
  return overlap / (sa.size + sb.size - overlap);
}

function scopeKeyFromBookIds(bookIds) {
  if (!Array.isArray(bookIds) || !bookIds.length) return 'all';
  return bookIds.map(String).sort().join(',');
}

function mapCopilotRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    question: row.question,
    normalizedQuestion: row.normalized_question,
    answer: row.answer,
    sources: row.sources || [],
    suggestions: row.suggestions || [],
    keywords: row.keywords || [],
    bookIds: row.book_ids || [],
    scopeKey: row.scope_key || 'all',
    askCount: row.ask_count || 1,
    engineVersion: row.engine_version || '',
    lastUser: {
      userId: row.last_user_id || '',
      userName: row.last_user_name || '',
      userRole: row.last_user_role || ''
    },
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function findCopilotMatch(list, q, bookIds, engineVersion) {
  const norm = normalizeQuestion(q);
  if (!norm) return null;
  const sk = scopeKeyFromBookIds(bookIds);
  const wantedVersion = String(engineVersion || '').trim();
  let exact = null;
  let best = null;
  let bestScore = 0;
  for (const item of list) {
    if (!item || !item.answer) continue;
    if (scopeKeyFromBookIds(item.bookIds) !== sk) continue;
    if (wantedVersion && String(item.engineVersion || '') !== wantedVersion) continue;
    if (normalizeQuestion(item.question) === norm) { exact = item; break; }
    const sim = questionSimilarity(item.question, q);
    if (sim > bestScore) { bestScore = sim; best = item; }
  }
  if (exact) return { entry: exact, matchType: 'exact', similarity: 1 };
  if (best && bestScore >= 0.82) return { entry: best, matchType: 'mirip', similarity: Number(bestScore.toFixed(2)) };
  return null;
}

async function handleCopilotHistory(req, res, query) {
  const sb = supabaseConfig();
  try {
    if (req.method === 'GET') {
      const wantMatch = String(query.match || '') === '1';
      const q = String(query.q || '').trim();
      const bookIds = query.bookIds ? String(query.bookIds).split(',').filter(Boolean) : [];
      const limit = Math.min(200, Math.max(1, parseInt(query.limit || '50', 10) || 50));

      if (sb) {
        const endpoint = `${sb.baseUrl}/rest/v1/copilot_questions?select=*&order=updated_at.desc&limit=500`;
        const r = await fetch(endpoint, { headers: sb.headers });
        const data = await r.json();
        if (!r.ok) return res.status(r.status).json({ status: 'ERROR', message: data.message || 'Gagal mengambil riwayat Copilot' });
        const list = (Array.isArray(data) ? data : []).map(mapCopilotRow);
        if (wantMatch) return res.status(200).json({ status: 'SUCCESS', data: findCopilotMatch(list, q, bookIds, query.v || '') });
        const qLower = q.toLowerCase();
        const filtered = qLower ? list.filter(x => String(x.question || '').toLowerCase().includes(qLower)) : list;
        return res.status(200).json({ status: 'SUCCESS', data: filtered.slice(0, limit) });
      }

      const list = readJsonFile(localCopilotHistoryFile(), []);
      const sorted = (Array.isArray(list) ? list : []).slice().sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
      if (wantMatch) {
        const normList = sorted.map(item => ({
          ...item,
          engineVersion: item.engineVersion || '',
          bookIds: Array.isArray(item.bookIds) ? item.bookIds : []
        }));
        return res.status(200).json({ status: 'SUCCESS', data: findCopilotMatch(normList, q, bookIds, query.v || '') });
      }
      const qLower = q.toLowerCase();
      const filtered = qLower ? sorted.filter(x => String(x.question || '').toLowerCase().includes(qLower)) : sorted;
      return res.status(200).json({ status: 'SUCCESS', data: filtered.slice(0, limit) });
    }

    if (req.method === 'POST') {
      const body = parseBody(req);
      const question = String(body.question || '').trim();
      const answer = String(body.answer || '').trim();
      if (!question || !answer) return res.status(400).json({ status: 'ERROR', message: 'question dan answer wajib diisi' });
      const normalizedQuestion = normalizeQuestion(question);
      const bookIds = Array.isArray(body.bookIds) ? body.bookIds.map(String) : [];
      const sk = scopeKeyFromBookIds(bookIds);
      const sources = Array.isArray(body.sources) ? body.sources : [];
      const suggestions = Array.isArray(body.suggestions) ? body.suggestions : [];
      const keywords = Array.isArray(body.keywords) ? body.keywords : [];
      const engineVersion = String(body.engineVersion || '').trim();
      const lastUser = {
        userId: String(body.userId || '').trim(),
        userName: String(body.userName || '').trim(),
        userRole: String(body.userRole || '').trim()
      };
      const nowIso = new Date().toISOString();

      if (sb) {
        const findEndpoint = `${sb.baseUrl}/rest/v1/copilot_questions?select=*&normalized_question=eq.${encodeURIComponent(normalizedQuestion)}&scope_key=eq.${encodeURIComponent(sk)}&limit=1`;
        const findRes = await fetch(findEndpoint, { headers: sb.headers });
        const found = await findRes.json();
        const existing = Array.isArray(found) && found[0] ? found[0] : null;

        if (existing) {
          const patchPayload = {
            question,
            answer,
            sources,
            suggestions,
            keywords,
            book_ids: bookIds,
            ask_count: String(existing.engine_version || '') === engineVersion ? ((parseInt(existing.ask_count, 10) || 1) + 1) : 1,
            engine_version: engineVersion,
            last_user_id: lastUser.userId,
            last_user_name: lastUser.userName,
            last_user_role: lastUser.userRole,
            updated_at: nowIso
          };
          const patchEndpoint = `${sb.baseUrl}/rest/v1/copilot_questions?id=eq.${encodeURIComponent(existing.id)}`;
          const patchRes = await fetch(patchEndpoint, {
            method: 'PATCH',
            headers: { ...sb.headers, Prefer: 'return=representation' },
            body: JSON.stringify(patchPayload)
          });
          const patched = await patchRes.json();
          if (!patchRes.ok) return res.status(patchRes.status).json({ status: 'ERROR', message: patched.message || 'Gagal memperbarui riwayat' });
          const saved = Array.isArray(patched) && patched[0] ? patched[0] : { ...existing, ...patchPayload };
          return res.status(200).json({ status: 'SUCCESS', data: mapCopilotRow(saved) });
        }

        const payload = {
          id: 'QA-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
          question,
          normalized_question: normalizedQuestion,
          scope_key: sk,
          book_ids: bookIds,
          answer,
          sources,
          suggestions,
          keywords,
          ask_count: 1,
          engine_version: engineVersion,
          last_user_id: lastUser.userId,
          last_user_name: lastUser.userName,
          last_user_role: lastUser.userRole,
          created_at: nowIso,
          updated_at: nowIso
        };
        const r = await fetch(`${sb.baseUrl}/rest/v1/copilot_questions`, {
          method: 'POST',
          headers: { ...sb.headers, Prefer: 'return=representation' },
          body: JSON.stringify(payload)
        });
        const inserted = await r.json();
        if (!r.ok) return res.status(r.status).json({ status: 'ERROR', message: inserted.message || 'Gagal menyimpan riwayat Copilot' });
        const saved = Array.isArray(inserted) && inserted[0] ? inserted[0] : payload;
        return res.status(200).json({ status: 'SUCCESS', data: mapCopilotRow(saved) });
      }

      // Fallback file lokal
      const list = readJsonFile(localCopilotHistoryFile(), []);
      const arr = Array.isArray(list) ? list : [];
      const idx = arr.findIndex(item => normalizeQuestion(item.question) === normalizedQuestion && (item.scopeKey || 'all') === sk);
      let record;
      if (idx >= 0) {
        const prev = arr[idx];
        record = {
          ...prev,
          question, answer, sources, suggestions, keywords, bookIds,
          scopeKey: sk,
          engineVersion,
          askCount: String(prev.engineVersion || '') === engineVersion ? ((parseInt(prev.askCount, 10) || 1) + 1) : 1,
          lastUser,
          updatedAt: nowIso
        };
        arr.splice(idx, 1);
      } else {
        record = {
          id: 'QA-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
          question, normalizedQuestion, answer, sources, suggestions, keywords, bookIds,
          scopeKey: sk, engineVersion, askCount: 1, lastUser, createdAt: nowIso, updatedAt: nowIso
        };
      }
      arr.unshift(record);
      writeJsonFile(localCopilotHistoryFile(), arr, 1500);
      return res.status(200).json({ status: 'SUCCESS', data: record });
    }

    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ status: 'ERROR', message: 'Method Not Allowed' });
  } catch (err) {
    return res.status(500).json({ status: 'ERROR', message: err.message });
  }
}

// ==================== KEGIATAN COMMENTS ====================
function localKegiatanCommentsFile() {
  return path.join(process.cwd(), 'server', 'data', 'kegiatan_comments.json');
}

function mapKegiatanCommentRow(row) {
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

async function handleKegiatanComments(req, res, query) {
  const sb = supabaseConfig();
  try {
    if (req.method === 'GET') {
      const kegiatanId = String(query.kegiatanId || '').trim();
      if (sb) {
        let endpoint = `${sb.baseUrl}/rest/v1/kegiatan_comments?select=*&order=created_at.asc`;
        if (kegiatanId) endpoint += `&kegiatan_id=eq.${encodeURIComponent(kegiatanId)}`;
        const r = await fetch(endpoint, { headers: sb.headers });
        const data = await r.json();
        if (!r.ok) return res.status(r.status).json({ status: 'ERROR', message: data.message || 'Gagal mengambil komentar' });
        return res.status(200).json({ status: 'SUCCESS', data: (Array.isArray(data) ? data : []).map(mapKegiatanCommentRow) });
      }
      let list = readJsonFile(localKegiatanCommentsFile(), []);
      list = (Array.isArray(list) ? list : []).slice().sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
      if (kegiatanId) list = list.filter(c => String(c.kegiatanId) === kegiatanId);
      return res.status(200).json({ status: 'SUCCESS', data: list });
    }

    if (req.method === 'POST') {
      const body = parseBody(req);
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
        return res.status(200).json({ status: 'SUCCESS', data: mapKegiatanCommentRow(saved) });
      }

      const list = readJsonFile(localKegiatanCommentsFile(), []);
      const arr = Array.isArray(list) ? list : [];
      arr.push(record);
      writeJsonFile(localKegiatanCommentsFile(), arr, 5000);
      return res.status(200).json({ status: 'SUCCESS', data: record });
    }

    if (req.method === 'DELETE') {
      const id = String(query.id || '').trim();
      if (!id) return res.status(400).json({ status: 'ERROR', message: 'id wajib diisi' });
      if (sb) {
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
      const list = readJsonFile(localKegiatanCommentsFile(), []);
      const arr = Array.isArray(list) ? list : [];
      const before = arr.length;
      const filtered = arr.filter(c => String(c.id) !== id && String(c.parentId || '') !== id);
      writeJsonFile(localKegiatanCommentsFile(), filtered, 5000);
      return res.status(200).json({ status: 'SUCCESS', data: { id, deleted: before - filtered.length } });
    }

    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).json({ status: 'ERROR', message: 'Method Not Allowed' });
  } catch (err) {
    return res.status(500).json({ status: 'ERROR', message: err.message });
  }
}

// ==================== READING HISTORY ====================
function localReadingHistoriesFile() {
  return path.join(process.cwd(), 'server', 'data', 'reading_histories.json');
}

function mapReadingHistoryRow(row) {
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

async function handleReadingHistory(req, res, query) {
  const sb = supabaseConfig();
  const userIdQ = String(query.userId || '').trim();
  const bookIdQ = String(query.bookId || '').trim();

  try {
    if (req.method === 'GET') {
      if (!userIdQ) return res.status(400).json({ status: 'ERROR', message: 'userId wajib diisi' });
      if (bookIdQ) {
        if (sb) {
          const endpoint = `${sb.baseUrl}/rest/v1/reading_histories?select=*&user_id=eq.${encodeURIComponent(userIdQ)}&book_id=eq.${encodeURIComponent(bookIdQ)}&limit=1`;
          const r = await fetch(endpoint, { headers: sb.headers });
          const data = await r.json();
          if (!r.ok) return res.status(r.status).json({ status: 'ERROR', message: data.message || 'Gagal mengambil riwayat baca' });
          const row = Array.isArray(data) && data[0] ? data[0] : null;
          return res.status(200).json({ status: 'SUCCESS', data: row ? mapReadingHistoryRow(row) : null });
        }
        const list = readJsonFile(localReadingHistoriesFile(), []);
        const record = (Array.isArray(list) ? list : []).find(h => String(h.user_id) === userIdQ && String(h.book_id) === bookIdQ);
        return res.status(200).json({ status: 'SUCCESS', data: record || null });
      }
      if (sb) {
        const endpoint = `${sb.baseUrl}/rest/v1/reading_histories?select=*&user_id=eq.${encodeURIComponent(userIdQ)}&order=updated_at.desc`;
        const r = await fetch(endpoint, { headers: sb.headers });
        const data = await r.json();
        if (!r.ok) return res.status(r.status).json({ status: 'ERROR', message: data.message || 'Gagal mengambil riwayat baca' });
        return res.status(200).json({ status: 'SUCCESS', data: (Array.isArray(data) ? data : []).map(mapReadingHistoryRow) });
      }
      const list = readJsonFile(localReadingHistoriesFile(), []);
      const filtered = (Array.isArray(list) ? list : [])
        .filter(h => String(h.user_id) === userIdQ)
        .sort((a, b) => new Date(b.updated_at || 0) - new Date(a.updated_at || 0));
      return res.status(200).json({ status: 'SUCCESS', data: filtered });
    }

    if (req.method === 'POST') {
      const body = parseBody(req);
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
          return res.status(200).json({ status: 'SUCCESS', data: mapReadingHistoryRow(saved) });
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
        return res.status(200).json({ status: 'SUCCESS', data: mapReadingHistoryRow(saved) });
      }

      // Fallback file lokal
      const list = readJsonFile(localReadingHistoriesFile(), []);
      const arr = Array.isArray(list) ? list : [];
      const idx = arr.findIndex(h => String(h.user_id) === finalUserId && String(h.book_id) === finalBookId);
      let record;
      if (idx >= 0) {
        const prev = arr[idx];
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
        arr[idx] = record;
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
        arr.unshift(record);
      }
      writeJsonFile(localReadingHistoriesFile(), arr);
      return res.status(200).json({ status: 'SUCCESS', data: record });
    }

    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ status: 'ERROR', message: 'Method Not Allowed' });
  } catch (err) {
    return res.status(500).json({ status: 'ERROR', message: err.message });
  }
}

// ==================== AI MODE (GEMINI) ====================
const AI_USAGE_FILE = path.join(process.cwd(), 'server', 'data', 'copilot_ai_usage.json');
let aiUsageMemory = Object.create(null);
const APPS_SCRIPT_API_URL = process.env.APPS_SCRIPT_URL || 'https://script.google.com/macros/s/AKfycbzVPoi7lg1ZW6SkD78awPwTLVB51HZQHGiV4R5hUmVD-hURswjVzVzNANX6wJGToYwT/exec';
let aiDbKeysCache = { keys: null, fetchedAt: 0 };

function decorateGeminiKey(key, idx, extra = {}) {
  const clean = String(key || '').trim();
  return {
    key: clean,
    index: idx + 1,
    label: extra.label || `Key ${idx + 1}`,
    last4: clean.slice(-4),
    keyId: crypto.createHash('sha256').update(clean).digest('hex').slice(0, 12),
    limit: parseInt(extra.limit, 10) || getGeminiDailyLimit(),
    gasUsed: parseInt(extra.gasUsed, 10) || 0,
    source: extra.source || 'env',
    dbId: extra.dbId || ''
  };
}

// Ambil daftar API key dari menu Super Admin "Database & Kuota API Gemini" (Google Sheet via Apps Script)
async function fetchGeminiKeysFromMenu() {
  const now = Date.now();
  if (aiDbKeysCache.keys && (now - aiDbKeysCache.fetchedAt) < 10000) return aiDbKeysCache.keys;
  try {
    const res = await fetch(APPS_SCRIPT_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'getApiKeys' }),
      redirect: 'follow',
      signal: AbortSignal.timeout(12000)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const rawList = (json && json.success && Array.isArray(json.data)) ? json.data : [];
    const keys = [];
    const seen = new Set();
    rawList.forEach(item => {
      if (!item || !item.apiKey) return;
      const status = String(item.status || 'Aktif').toLowerCase();
      if (status === 'nonaktif' || status === 'non aktif' || status === 'disabled') return;
      const key = String(item.apiKey).trim();
      if (key.length <= 10 || seen.has(key)) return;
      seen.add(key);
      keys.push(decorateGeminiKey(key, keys.length, {
        label: `Key ${keys.length + 1}`,
        limit: item.limit,
        gasUsed: item.terpakai,
        source: 'db',
        dbId: item.id || ''
      }));
    });
    aiDbKeysCache = { keys, fetchedAt: now };
    return keys;
  } catch (e) {
    console.warn('Gagal mengambil daftar API key dari menu Super Admin:', e.message);
    if (aiDbKeysCache.keys) return aiDbKeysCache.keys;
    return null;
  }
}

function getGeminiKeysFromEnv() {
  const rawValues = [];
  if (process.env.GEMINI_API_KEY) rawValues.push(process.env.GEMINI_API_KEY);
  if (process.env.GEMINI_API_KEYS) rawValues.push(process.env.GEMINI_API_KEYS);
  for (let i = 1; i <= 8; i++) {
    const val = process.env[`GEMINI_API_KEY_${i}`];
    if (val) rawValues.push(val);
  }
  const keys = [];
  const seen = new Set();
  for (const raw of rawValues) {
    String(raw || '').split(/[,\n;]+/).forEach(part => {
      const key = part.trim();
      if (key.length <= 10 || seen.has(key)) return;
      seen.add(key);
      keys.push(decorateGeminiKey(key, keys.length, { source: 'env' }));
    });
  }
  return keys;
}

async function getActiveGeminiKeys() {
  const menuKeys = await fetchGeminiKeysFromMenu();
  if (menuKeys && menuKeys.length) return menuKeys;
  return getGeminiKeysFromEnv();
}

async function incrementMenuKeyUsage(keyInfo) {
  if (!keyInfo || keyInfo.source !== 'db' || !keyInfo.key) return;
  try {
    await fetch(APPS_SCRIPT_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'incrementKeyUsage', apiKey: keyInfo.key }),
      redirect: 'follow',
      signal: AbortSignal.timeout(6000)
    });
  } catch (e) { }
}

function getGeminiDailyLimit() {
  const n = parseInt(process.env.GEMINI_DAILY_LIMIT || process.env.GEMINI_DAILY_LIMIT_PER_KEY || '200', 10);
  return Number.isFinite(n) && n > 0 ? n : 200;
}

function todayAiDate() {
  return new Date().toISOString().slice(0, 10);
}

function readAiUsageLocal() {
  try {
    if (!fs.existsSync(AI_USAGE_FILE)) return { ...aiUsageMemory };
    const parsed = JSON.parse(fs.readFileSync(AI_USAGE_FILE, 'utf8'));
    if (parsed && typeof parsed === 'object') return { ...parsed, ...aiUsageMemory };
  } catch (e) { }
  return { ...aiUsageMemory };
}

function writeAiUsageLocal(map) {
  try {
    const dir = path.dirname(AI_USAGE_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(AI_USAGE_FILE, JSON.stringify(map, null, 2), 'utf8');
  } catch (e) { }
}

function mapAiUsageRow(row) {
  return {
    id: row.id,
    key_id: row.key_id,
    date: row.usage_date,
    label: row.label || '',
    last4: row.last4 || '',
    count: parseInt(row.request_count, 10) || 0,
    quotaExceeded: Boolean(row.quota_exceeded),
    cooldownUntil: row.cooldown_until ? new Date(row.cooldown_until).getTime() : 0,
    lastError: row.last_error || '',
    lastUsedAt: row.last_used_at || null,
    updatedAt: row.updated_at || null
  };
}

async function readAiUsageMap(sb, date) {
  const map = new Map();
  const local = readAiUsageLocal();
  Object.values(local).forEach(rec => {
    if (rec && rec.date === date && rec.key_id) map.set(rec.key_id, rec);
  });
  if (sb) {
    try {
      const r = await fetch(`${sb.baseUrl}/rest/v1/copilot_ai_usage?select=*&usage_date=eq.${encodeURIComponent(date)}`, {
        headers: sb.headers,
        signal: AbortSignal.timeout(8000)
      });
      if (r.ok) {
        const data = await r.json();
        if (Array.isArray(data)) {
          data.forEach(row => {
            const rec = mapAiUsageRow(row);
            if (rec.key_id) map.set(rec.key_id, rec);
          });
        }
      }
    } catch (e) { }
  }
  return map;
}

async function saveAiUsageRecord(sb, rec) {
  try {
    aiUsageMemory[rec.id] = rec;
    const local = readAiUsageLocal();
    local[rec.id] = rec;
    const keys = Object.keys(local);
    if (keys.length > 120) {
      keys.sort((a, b) => new Date(local[a].updatedAt || 0) - new Date(local[b].updatedAt || 0));
      keys.slice(0, keys.length - 80).forEach(k => delete local[k]);
    }
    writeAiUsageLocal(local);
  } catch (e) { }
  if (sb) {
    try {
      await fetch(`${sb.baseUrl}/rest/v1/copilot_ai_usage?on_conflict=id`, {
        method: 'POST',
        headers: { ...sb.headers, Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({
          id: rec.id,
          key_id: rec.key_id,
          usage_date: rec.date,
          label: rec.label || '',
          last4: rec.last4 || '',
          request_count: rec.count || 0,
          quota_exceeded: Boolean(rec.quotaExceeded),
          cooldown_until: rec.cooldownUntil ? new Date(rec.cooldownUntil).toISOString() : null,
          last_error: rec.lastError || '',
          last_used_at: rec.lastUsedAt || null,
          updated_at: rec.updatedAt || new Date().toISOString()
        }),
        signal: AbortSignal.timeout(6000)
      });
    } catch (e) { }
  }
}

async function handleAiStatus(req, res) {
  try {
    const sb = supabaseConfig();
    const keys = await getActiveGeminiKeys();
    const defaultLimit = getGeminiDailyLimit();
    const date = todayAiDate();
    const now = Date.now();
    if (!keys.length) {
      return res.status(200).json({
        status: 'SUCCESS',
        data: { configured: false, keys: [], totalLimit: 0, totalUsed: 0, totalRemaining: 0, available: false, date }
      });
    }
    const usageMap = await readAiUsageMap(sb, date);
    const keysStatus = keys.map(k => {
      const keyLimit = k.limit || defaultLimit;
      const u = usageMap.get(k.keyId) || { count: 0, quotaExceeded: false, cooldownUntil: 0, lastError: '', lastUsedAt: null };
      const effectiveUsed = Math.max(u.count || 0, k.gasUsed || 0);
      const exhausted = Boolean(u.quotaExceeded) || effectiveUsed >= keyLimit;
      const cooling = (u.cooldownUntil || 0) > now;
      const remaining = exhausted ? 0 : Math.max(0, keyLimit - effectiveUsed);
      const status = exhausted ? 'habis' : cooling ? 'cooldown' : 'siap';
      return {
        label: k.label,
        last4: k.last4,
        used: effectiveUsed,
        limit: keyLimit,
        remaining,
        quotaExceeded: Boolean(u.quotaExceeded),
        cooldownUntil: u.cooldownUntil || 0,
        cooldownActive: cooling,
        status,
        lastError: u.lastError || '',
        lastUsedAt: u.lastUsedAt || null,
        source: k.source
      };
    });
    const totalRemaining = keysStatus.reduce((acc, k) => acc + k.remaining, 0);
    const totalUsed = keysStatus.reduce((acc, k) => acc + k.used, 0);
    const totalLimit = keysStatus.reduce((acc, k) => acc + k.limit, 0);
    return res.status(200).json({
      status: 'SUCCESS',
      data: {
        configured: true,
        keys: keysStatus,
        totalLimit,
        totalUsed,
        totalRemaining,
        available: keysStatus.some(k => k.status === 'siap'),
        source: keys[0].source === 'db' ? 'menu-super-admin' : 'environment',
        model: process.env.GEMINI_MODEL || 'auto (lite)',
        date
      }
    });
  } catch (err) {
    return res.status(500).json({ status: 'ERROR', message: err.message });
  }
}

async function handleAiAnswer(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ status: 'ERROR', message: 'Method Not Allowed' });
  }
  try {
    const body = parseBody(req);
    const question = String(body.question || '').trim();
    const localAnswer = String(body.localAnswer || '').trim().slice(0, 12000);
    const intent = String(body.intent || '').trim();
    const sources = Array.isArray(body.sources) ? body.sources.slice(0, 12) : [];
    if (!question || !localAnswer) {
      return res.status(400).json({ status: 'ERROR', message: 'question dan localAnswer wajib diisi' });
    }
    const keys = await getActiveGeminiKeys();
    if (!keys.length) {
      return res.status(200).json({ status: 'SUCCESS', data: { ok: false, configured: false, reason: 'Belum ada API key Gemini di menu Super Admin maupun environment server.' } });
    }

    // Guardrail: AI hanya untuk pertanyaan pembelajaran berbasis materi/sumber sekolah
    const allowedSourceTypes = new Set(['book', 'forum', 'kegiatan_comment']);
    const hasTrustedLearningSource = sources.some(s => s && allowedSourceTypes.has(String(s.sourceType || 'book')));
    if (intent !== 'multi_qa' || !hasTrustedLearningSource) {
      return res.status(200).json({ status: 'SUCCESS', data: { ok: false, configured: true, reason: 'Di luar cakupan AI belajar; memakai jawaban lokal.' } });
    }
    if (/\b(politik|pemilu|capres|cawapres|partai|judi|slot|togel|game|gim|film|drakor|zodiak|ramalan|pacaran|pacar|resep\s+masakan|coding|programming|source\s*code|password|api\s*key|token|data\s+siswa|nilai\s+siswa|rapor\s+siswa|nik\s+siswa)\b/i.test(question)) {
      return res.status(200).json({ status: 'SUCCESS', data: { ok: false, configured: true, reason: 'Pertanyaan di luar cakupan sekolah/pembelajaran.' } });
    }

    const compactAnswer = localAnswer.slice(0, 3200);
    const compactSources = sources.slice(0, 5).map(s => ({
      nama: s.bookName || '',
      mapel: s.mapel || '',
      halaman: s.page || null,
      jenis: s.sourceType || 'book',
      label: s.sourceLabel || ''
    }));
    const compactHistory = (Array.isArray(body.history) ? body.history.slice(-6) : [])
      .filter(m => m && (m.role === 'user' || m.role === 'assistant') && m.text)
      .map(m => ({ peran: m.role, teks: String(m.text).slice(0, 500) }));

    const promptText = `Kamu "Copilot Belajar PKBM". Jawab pertanyaan siswa dengan bahasa Indonesia yang jelas, ramah, dan ringkas (maksimal ±160 kata). Gunakan HANYA data referensi di bawah.

Aturan:
1. Jawab langsung pertanyaannya dulu, lalu bagian akhir "📚 Kaitannya dengan sumber referensi:".
2. Gunakan riwayat percakapan hanya untuk memahami pertanyaan lanjutan (mis. "contohnya?", "maksudnya?"), bukan sebagai sumber fakta baru.
3. Jangan menambah fakta, judul, halaman, angka, atau rumus di luar data referensi.
4. Pertahankan angka/nama/alamat persis seperti data referensi.
5. Teks polos tanpa markdown (** atau #). Boleh emoji dan bullet •.
6. Jika data belum tersedia, bilang jujur.

Riwayat percakapan sebelumnya:
${JSON.stringify(compactHistory)}

Pertanyaan saat ini: ${question}

Data referensi:
${JSON.stringify({ jawabanLokal: compactAnswer, sumber: compactSources })}

Jawaban akhir:`;

    const configuredModel = String(process.env.GEMINI_MODEL || '').trim();
    const candidateModels = [...new Set([
      configuredModel,
      'gemini-flash-lite-latest',
      'gemini-2.5-flash-lite',
      'gemini-2.0-flash-lite',
      'gemini-3.1-flash-lite',
      'gemini-3-flash-preview',
      'gemini-flash-latest',
      'gemini-2.5-flash',
      'gemini-1.5-flash'
    ].filter(Boolean))].slice(0, 5);

    const payload = {
      contents: [{ role: 'user', parts: [{ text: promptText }] }],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 650,
        candidateCount: 1
      }
    };

    const sb = supabaseConfig();
    const date = todayAiDate();
    const limit = getGeminiDailyLimit();
    const now = Date.now();
    const usageMap = await readAiUsageMap(sb, date);
    let aiText = '';
    let usedModel = '';
    let usedKey = null;
    let usedUsage = null;
    let lastError = '';

    for (const keyInfo of keys) {
      const keyLimit = keyInfo.limit || limit;
      const prevUsage = usageMap.get(keyInfo.keyId) || { count: 0, quotaExceeded: false, cooldownUntil: 0, lastError: '', lastUsedAt: null };
      const effectivePrevUsed = Math.max(prevUsage.count || 0, keyInfo.gasUsed || 0);
      const exhausted = Boolean(prevUsage.quotaExceeded) || effectivePrevUsed >= keyLimit;
      const cooling = (prevUsage.cooldownUntil || 0) > now;
      if (exhausted || cooling) {
        lastError = `${keyInfo.label} (…${keyInfo.last4}) ${exhausted ? 'kuota habis' : 'sedang cooldown'}`;
        continue;
      }

      let keyBlocked = false;
      for (const model of candidateModels) {
        try {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(keyInfo.key)}`;
          const resp = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(20000)
          });
          if (resp.ok) {
            const json = await resp.json();
            const parts = json?.candidates?.[0]?.content?.parts || [];
            const text = parts.filter(p => typeof p.text === 'string' && !p.thought).map(p => p.text).join('').trim();
            if (text) {
              aiText = text;
              usedModel = model;
              usedKey = keyInfo;
              usedUsage = prevUsage;
              break;
            }
            lastError = `${keyInfo.label}: respons kosong`;
            continue;
          }
          const errText = await resp.text().catch(() => '');
          lastError = `${keyInfo.label} model ${model}: HTTP ${resp.status}`;
          if (resp.status === 429 || resp.status === 401 || resp.status === 403) {
            const isDaily = resp.status === 429 && /(per\s*day|daily|perday|\brpd\b|free_tier|quota.*day|day.*quota)/i.test(errText);
            const cooldownMs = resp.status === 429 ? (isDaily ? 24 * 60 * 60 * 1000 : 5 * 60 * 1000) : 60 * 60 * 1000;
            const failRec = {
              id: `${date}|${keyInfo.keyId}`,
              key_id: keyInfo.keyId,
              date,
              label: keyInfo.label,
              last4: keyInfo.last4,
              count: prevUsage.count || 0,
              quotaExceeded: isDaily,
              cooldownUntil: now + cooldownMs,
              lastError: `${lastError}${errText ? ' ' + errText.replace(/\s+/g, ' ').slice(0, 140) : ''}`,
              lastUsedAt: prevUsage.lastUsedAt || null,
              updatedAt: new Date().toISOString()
            };
            usageMap.set(keyInfo.keyId, failRec);
            await saveAiUsageRecord(sb, failRec);
            keyBlocked = true;
            break;
          }
        } catch (err) {
          lastError = `${keyInfo.label} model ${model}: ${err.message}`;
        }
      }

      if (aiText) break;
      if (!keyBlocked) {
        const failRec = {
          id: `${date}|${keyInfo.keyId}`,
          key_id: keyInfo.keyId,
          date,
          label: keyInfo.label,
          last4: keyInfo.last4,
          count: prevUsage.count || 0,
          quotaExceeded: false,
          cooldownUntil: now + 30000,
          lastError: lastError.slice(0, 200),
          lastUsedAt: prevUsage.lastUsedAt || null,
          updatedAt: new Date().toISOString()
        };
        usageMap.set(keyInfo.keyId, failRec);
        await saveAiUsageRecord(sb, failRec);
      }
    }

    if (!aiText || !usedKey) {
      return res.status(200).json({ status: 'SUCCESS', data: { ok: false, configured: true, reason: lastError || 'Semua API key Gemini sedang tidak tersedia.' } });
    }

    // Bersihkan markdown sederhana
    aiText = aiText
      .replace(/\*\*(.*?)\*\*/g, '$1')
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/```[\s\S]*?```/g, '')
      .trim();

    // Catat pemakaian kuota (request berhasil)
    const newCount = (usedUsage.count || 0) + 1;
    const successRec = {
      id: `${date}|${usedKey.keyId}`,
      key_id: usedKey.keyId,
      date,
      label: usedKey.label,
      last4: usedKey.last4,
      count: newCount,
      quotaExceeded: false,
      cooldownUntil: 0,
      lastError: '',
      lastUsedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    usageMap.set(usedKey.keyId, successRec);
    await saveAiUsageRecord(sb, successRec);
    await incrementMenuKeyUsage(usedKey);

    // Validasi angka penting dari jawaban lokal tetap ada
    const numberTokens = (localAnswer.match(/\d[\d.,]{1,}/g) || []).filter(t => t.replace(/[^\d]/g, '').length >= 2);
    const missingNumbers = numberTokens.filter(t => !aiText.includes(t.replace(/,/g, '.')) && !aiText.includes(t));
    if (missingNumbers.length > 0 || aiText.length < 25) {
      return res.status(200).json({
        status: 'SUCCESS',
        data: { ok: false, configured: true, reason: 'Validasi angka gagal; memakai jawaban lokal.', model: usedModel, key: { label: usedKey.label, last4: usedKey.last4, remaining: Math.max(0, (usedKey.limit || limit) - Math.max(newCount, (usedKey.gasUsed || 0) + 1)), limit: usedKey.limit || limit } }
      });
    }

    return res.status(200).json({
      status: 'SUCCESS',
      data: {
        ok: true,
        configured: true,
        answer: aiText,
        model: usedModel,
        key: {
          label: usedKey.label,
          last4: usedKey.last4,
          remaining: Math.max(0, (usedKey.limit || limit) - Math.max(newCount, (usedKey.gasUsed || 0) + 1)),
          limit: usedKey.limit || limit
        }
      }
    });
  } catch (err) {
    return res.status(500).json({ status: 'ERROR', message: err.message });
  }
}

export async function handleCopilotApi(req, res) {
  const query = req.query || {};
  const action = String(query.action || '').trim();
  try {
    if (action === 'book-texts') return await handleBookTexts(req, res);
    if (action === 'book-text') return await handleBookText(req, res, query.bookId);
    if (action === 'copilot-history') return await handleCopilotHistory(req, res, query);
    if (action === 'kegiatan-comments') return await handleKegiatanComments(req, res, query);
    if (action === 'reading-history') return await handleReadingHistory(req, res, query);
    if (action === 'ai-answer') return await handleAiAnswer(req, res);
    if (action === 'ai-status') return await handleAiStatus(req, res);
    return res.status(404).json({ status: 'ERROR', message: 'Action API Copilot tidak ditemukan' });
  } catch (err) {
    return res.status(500).json({ status: 'ERROR', message: err.message });
  }
}

export default handleCopilotApi;
