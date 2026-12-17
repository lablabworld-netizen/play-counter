// play-counter: Cloudflare Worker + D1
// POST /play   body = game name (e.g. garapon) -> +1
// GET  /counts -> {"garapon": 123, ...}
// Bind a D1 database as "DB". The table is created on first use.

const ORIGINS = ['https://lablab-studio.com', 'https://www.lablab-studio.com'];
const GAME = /^[a-z0-9-]{1,40}$/;

function cors(req) {
  const o = req.headers.get('Origin') || '';
  return {
    'Access-Control-Allow-Origin': ORIGINS.includes(o) ? o : ORIGINS[0],
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin',
  };
}

async function run(env, sql, ...args) {
  try {
    return await env.DB.prepare(sql).bind(...args).all();
  } catch (e) {
    if (!String(e).includes('no such table')) throw e;
    await env.DB.prepare('CREATE TABLE IF NOT EXISTS plays (game TEXT PRIMARY KEY, n INTEGER NOT NULL DEFAULT 0)').run();
    return await env.DB.prepare(sql).bind(...args).all();
  }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const h = cors(req);
    if (req.method === 'OPTIONS') return new Response(null, { headers: h });

    if (url.pathname === '/play' && req.method === 'POST') {
      // only accept writes from our own site
      if (!ORIGINS.includes(req.headers.get('Origin') || '')) return new Response('forbidden', { status: 403, headers: h });
      const game = (await req.text()).trim().slice(0, 41);
      if (!GAME.test(game)) return new Response('bad game', { status: 400, headers: h });
      await run(env, 'INSERT INTO plays (game, n) VALUES (?, 1) ON CONFLICT(game) DO UPDATE SET n = n + 1', game);
      return new Response('ok', { headers: h });
    }

    if (url.pathname === '/counts' && req.method === 'GET') {
      const { results } = await run(env, 'SELECT game, n FROM plays');
      const out = {};
      for (const r of results) out[r.game] = r.n;
      return new Response(JSON.stringify(out), {
        headers: { ...h, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60' },
      });
    }

    return new Response('not found', { status: 404, headers: h });
  },
};
