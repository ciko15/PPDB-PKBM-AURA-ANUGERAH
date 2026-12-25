module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).send('Method Not Allowed');
  }

  const { token } = req.query;
  if (!token || typeof token !== 'string' || token.length < 16) {
    return res.status(404).send('Not Found');
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY);
  if (!supabaseUrl || !serviceKey) {
    return res.status(500).send('Server configuration error');
  }

  try {
    const endpoint = `${supabaseUrl.replace(/\/+$/, '')}/rest/v1/html_pages?share_token=eq.${encodeURIComponent(token)}&is_public=eq.true&select=content&limit=1`;
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        Accept: 'application/json'
      }
    });

    if (!response.ok) {
      return res.status(404).send('Not Found');
    }

    const rows = await response.json();
    if (!Array.isArray(rows) || rows.length === 0 || !rows[0].content) {
      return res.status(404).send('Not Found');
    }

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.setHeader('Content-Security-Policy', "frame-ancestors 'self'");
    return res.status(200).send(rows[0].content);
  } catch (err) {
    return res.status(404).send('Not Found');
  }
};
