// Vercel Serverless Function: Gemini proxy for KTKP (/ktkp)
// Set the environment variable GEMINI_API_KEY in Vercel → Project → Settings → Environment Variables.
// GET  /api/gemini            -> { ok, hasKey }
// POST /api/gemini {path, method, body} -> forwards to Google Generative Language API

const BASE = 'https://generativelanguage.googleapis.com/v1beta/';
const ALLOWED = [/^models(\?pageSize=\d+)?$/, /^models\/[A-Za-z0-9._-]+:generateContent$/];

module.exports = async function handler(req, res) {
  const key = process.env.GEMINI_API_KEY || '';
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'GET') {
    return res.status(200).json({ ok: true, hasKey: !!key });
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ error: { message: 'Method not allowed' } });
  }

  // only allow calls coming from this site
  const origin = req.headers.origin || '';
  const host = req.headers['x-forwarded-host'] || req.headers.host || '';
  if (origin && host && !origin.endsWith('//' + host)) {
    return res.status(403).json({ error: { message: 'Forbidden origin' } });
  }
  if (!key) {
    return res.status(501).json({ error: { message: 'NO_SERVER_KEY' } });
  }

  let payload = req.body;
  if (typeof payload === 'string') { try { payload = JSON.parse(payload); } catch (e) { payload = {}; } }
  const path = String((payload && payload.path) || '');
  if (!ALLOWED.some((re) => re.test(path))) {
    return res.status(400).json({ error: { message: 'Path not allowed' } });
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 55000);
  try {
    const isPost = path.includes(':generateContent');
    const r = await fetch(BASE + path, {
      method: isPost ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: isPost ? JSON.stringify(payload.body || {}) : undefined,
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    const text = await r.text();
    res.status(r.status);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.send(text);
  } catch (e) {
    clearTimeout(timer);
    if (e.name === 'AbortError') return res.status(504).json({ error: { code: 504, message: 'Gemini timeout' } });
    return res.status(502).json({ error: { message: 'Upstream error: ' + e.message } });
  }
};

module.exports.config = { maxDuration: 60 };
