const crypto = require('crypto');

function generateToken(length = 24) {
  return crypto.randomBytes(Math.ceil(length / 2)).toString('hex').slice(0, length);
}

module.exports = async function handler(req, res) {
  const { id } = req.query;
  if (!id) {
    return res.status(400).json({ error: 'ID halaman diperlukan.' });
  }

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
      const endpoint = `${baseUrl}/rest/v1/html_pages?id=eq.${encodeURIComponent(id)}&limit=1`;
      const r = await fetch(endpoint, { method: 'GET', headers });
      const data = await r.json();
      if (!r.ok || !Array.isArray(data) || data.length === 0) {
        return res.status(404).json({ error: 'Halaman tidak ditemukan.' });
      }
      return res.status(200).json({ page: data[0] });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  if (req.method === 'PATCH') {
    try {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const updateFields = { updated_at: new Date().toISOString() };
      if (typeof body.is_public === 'boolean') updateFields.is_public = body.is_public;
      if (body.revoke_token) {
        updateFields.share_token = generateToken(24);
        updateFields.is_public = false;
      }
      if (typeof body.title === 'string') updateFields.title = body.title;
      if (typeof body.description === 'string') updateFields.description = body.description;
      if (typeof body.content === 'string') updateFields.content = body.content;

      const endpoint = `${baseUrl}/rest/v1/html_pages?id=eq.${encodeURIComponent(id)}`;
      const r = await fetch(endpoint, {
        method: 'PATCH',
        headers: { ...headers, Prefer: 'return=representation' },
        body: JSON.stringify(updateFields)
      });
      const data = await r.json();
      if (!r.ok || !Array.isArray(data) || data.length === 0) {
        return res.status(404).json({ error: 'Gagal memperbarui halaman.' });
      }
      return res.status(200).json({ page: data[0] });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  if (req.method === 'DELETE') {
    try {
      const endpoint = `${baseUrl}/rest/v1/html_pages?id=eq.${encodeURIComponent(id)}`;
      const r = await fetch(endpoint, { method: 'DELETE', headers });
      if (!r.ok) {
        return res.status(r.status).json({ error: 'Gagal menghapus halaman.' });
      }
      return res.status(200).json({ deleted: true });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  res.setHeader('Allow', 'GET, PATCH, DELETE');
  return res.status(405).json({ error: 'Method Not Allowed' });
};
