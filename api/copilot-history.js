// Vercel Serverless Function: Riwayat & cache pertanyaan Copilot lintas semua pengguna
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
  return path.join(process.cwd(), 'server', 'data', 'copilot_history.json');
}

function readLocalHistory() {
  try {
    const p = localFile();
    if (!fs.existsSync(p)) return [];
    const data = JSON.parse(fs.readFileSync(p, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch (e) {
    return [];
  }
}

function writeLocalHistory(list) {
  try {
    const p = localFile();
    const dir = path.dirname(p);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(p, JSON.stringify((list || []).slice(0, 1500), null, 2), 'utf8');
  } catch (e) { }
}

function normalizeQuestion(q) {
  return String(q || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function tokens(q) {
  return new Set(normalizeQuestion(q).split(' ').filter(t => t.length >= 3));
}

function similarity(a, b) {
  const sa = tokens(a);
  const sb = tokens(b);
  if (!sa.size || !sb.size) return 0;
  let overlap = 0;
  sa.forEach(t => { if (sb.has(t)) overlap++; });
  return overlap / (sa.size + sb.size - overlap);
}

function scopeKey(bookIds) {
  if (!Array.isArray(bookIds) || !bookIds.length) return 'all';
  return bookIds.map(String).sort().join(',');
}

function mapRow(row) {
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

function findMatch(list, q, bookIds, engineVersion) {
  const norm = normalizeQuestion(q);
  if (!norm) return null;
  const sk = scopeKey(bookIds);
  const wantedVersion = String(engineVersion || '').trim();
  let exact = null;
  let best = null;
  let bestScore = 0;
  for (const item of list) {
    if (!item || !item.answer) continue;
    if (scopeKey(item.bookIds) !== sk) continue;
    if (wantedVersion && String(item.engineVersion || '') !== wantedVersion) continue;
    if (normalizeQuestion(item.question) === norm) { exact = item; break; }
    const sim = similarity(item.question, q);
    if (sim > bestScore) { bestScore = sim; best = item; }
  }
  if (exact) return { entry: exact, matchType: 'exact', similarity: 1 };
  if (best && bestScore >= 0.82) return { entry: best, matchType: 'mirip', similarity: Number(bestScore.toFixed(2)) };
  return null;
}

export default async function handler(req, res) {
  const sb = supabaseConfig();
  try {
    if (req.method === 'GET') {
      const wantMatch = String(req.query?.match || '') === '1';
      const q = String(req.query?.q || '').trim();
      const bookIds = req.query?.bookIds ? String(req.query.bookIds).split(',').filter(Boolean) : [];
      const limit = Math.min(200, Math.max(1, parseInt(req.query?.limit || '50', 10) || 50));

      if (sb) {
        const endpoint = `${sb.baseUrl}/rest/v1/copilot_questions?select=*&order=updated_at.desc&limit=500`;
        const r = await fetch(endpoint, { headers: sb.headers });
        const data = await r.json();
        if (!r.ok) return res.status(r.status).json({ status: 'ERROR', message: data.message || 'Gagal mengambil riwayat Copilot' });
        const list = (Array.isArray(data) ? data : []).map(mapRow);
        if (wantMatch) return res.status(200).json({ status: 'SUCCESS', data: findMatch(list, q, bookIds, req.query?.v || '') });
        const qLower = q.toLowerCase();
        const filtered = qLower ? list.filter(x => String(x.question || '').toLowerCase().includes(qLower)) : list;
        return res.status(200).json({ status: 'SUCCESS', data: filtered.slice(0, limit) });
      }

      const list = readLocalHistory().sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
      if (wantMatch) return res.status(200).json({ status: 'SUCCESS', data: findMatch(list, q, bookIds, req.query?.v || '') });
      const qLower = q.toLowerCase();
      const filtered = qLower ? list.filter(x => String(x.question || '').toLowerCase().includes(qLower)) : list;
      return res.status(200).json({ status: 'SUCCESS', data: filtered.slice(0, limit) });
    }

    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const question = String(body.question || '').trim();
      const answer = String(body.answer || '').trim();
      if (!question || !answer) return res.status(400).json({ status: 'ERROR', message: 'question dan answer wajib diisi' });
      const normalizedQuestion = normalizeQuestion(question);
      const bookIds = Array.isArray(body.bookIds) ? body.bookIds.map(String) : [];
      const sk = scopeKey(bookIds);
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
        // Cari apakah pertanyaan + scope sama sudah ada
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
          return res.status(200).json({ status: 'SUCCESS', data: mapRow(saved) });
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
        return res.status(200).json({ status: 'SUCCESS', data: mapRow(saved) });
      }

      // Fallback file lokal
      const list = readLocalHistory();
      const idx = list.findIndex(item => normalizeQuestion(item.question) === normalizedQuestion && (item.scopeKey || 'all') === sk);
      let record;
      if (idx >= 0) {
        record = {
          ...list[idx],
          question, answer, sources, suggestions, keywords, bookIds,
          scopeKey: sk,
          engineVersion,
          askCount: String(list[idx].engineVersion || '') === engineVersion ? ((parseInt(list[idx].askCount, 10) || 1) + 1) : 1,
          lastUser,
          updatedAt: nowIso
        };
        list.splice(idx, 1);
      } else {
        record = {
          id: 'QA-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
          question, normalizedQuestion, answer, sources, suggestions, keywords, bookIds,
          scopeKey: sk, engineVersion, askCount: 1, lastUser, createdAt: nowIso, updatedAt: nowIso
        };
      }
      list.unshift(record);
      writeLocalHistory(list);
      return res.status(200).json({ status: 'SUCCESS', data: record });
    }

    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ status: 'ERROR', message: 'Method Not Allowed' });
  } catch (err) {
    return res.status(500).json({ status: 'ERROR', message: err.message });
  }
}
