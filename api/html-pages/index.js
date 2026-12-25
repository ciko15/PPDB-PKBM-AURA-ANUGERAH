const crypto = require('crypto');

function generateToken(length = 24) {
  return crypto.randomBytes(Math.ceil(length / 2)).toString('hex').slice(0, length);
}

module.exports = async function handler(req, res) {
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY);
  if (!supabaseUrl || !serviceKey) {
    return res.status(500).json({ error: 'SUPABASE_URL atau SUPABASE_SERVICE_ROLE_KEY belum diatur di Vercel.' });
  }

  const baseUrl = supabaseUrl.replace(/\/+$/, '');
  const headers = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    'Content-Type': 'application/json',
    Accept: 'application/json'
  };

  if (req.method === 'GET') {
    try {
      const endpoint = `${baseUrl}/rest/v1/html_pages?select=id,title,description,is_public,share_token,created_at,updated_at&order=updated_at.desc`;
      const r = await fetch(endpoint, { method: 'GET', headers });
      const data = await r.json();
      if (!r.ok) {
        return res.status(r.status).json({ error: data.message || 'Gagal mengambil data dari Supabase' });
      }
      return res.status(200).json({ pages: Array.isArray(data) ? data : [] });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  if (req.method === 'POST') {
    try {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const { id, title, description, content, is_public, share_token } = body;
      if (!id || !title || !content) {
        return res.status(400).json({ error: 'id, title, dan content wajib diisi.' });
      }

      const now = new Date().toISOString();
      const payload = {
        id: String(id),
        title: String(title),
        description: String(description || ''),
        content: String(content),
        is_public: typeof is_public === 'boolean' ? is_public : false,
        share_token: (share_token && String(share_token).length >= 16) ? String(share_token) : generateToken(24),
        updated_at: now
      };

      const endpoint = `${baseUrl}/rest/v1/html_pages?on_conflict=id`;
      const r = await fetch(endpoint, {
        method: 'POST',
        headers: {
          ...headers,
          Prefer: 'resolution=merge-duplicates,return=representation'
        },
        body: JSON.stringify(payload)
      });

      const data = await r.json();
      if (!r.ok) {
        return res.status(r.status).json({ error: data.message || 'Gagal menyimpan ke Supabase' });
      }
      const saved = Array.isArray(data) && data[0] ? data[0] : payload;
      return res.status(200).json({ page: saved });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ error: 'Method Not Allowed' });
};
