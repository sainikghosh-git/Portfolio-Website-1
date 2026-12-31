/**
 * Local preview server for the contact form + admin inbox.
 *
 *   node dev-server.js
 *
 * Serves your static site AND the /api routes with an in-memory message list,
 * so you can test the whole flow on localhost without deploying and without
 * touching any real credentials.
 *
 * This is a development tool only. It is NOT used by Vercel.
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

process.env.SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('base64url');

const { validateContact } = require('./api/_lib/validate.js');
const { rateLimit, clientIp } = require('./api/_lib/rate-limit.js');
const { verifyPassword, isAuthenticated, setSessionCookie, clearSessionCookie } =
  require('./api/_lib/auth.js');

const PORT = 8080;
const ROOT = fs.realpathSync(__dirname);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.pdf': 'application/pdf',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.xml': 'application/xml',
  '.txt': 'text/plain',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

// ---- in-memory "database" ----
// Starts empty so the inbox only ever shows real submissions.
// Set SEED_DEMO=1 if you specifically want sample rows for UI work.
let messages = [];
let nextId = 1;

if (process.env.SEED_DEMO === '1') {
  messages = [
    {
      id: nextId++, name: 'Sample Sender', email: 'sample@example.com',
      subject: 'Demo message',
      message: 'This is a seeded demo row.\n\nDelete me.',
      is_read: false, created_at: new Date().toISOString(),
    },
  ];
}

function sendJson(res, status, body, extraHeaders = {}) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > 20_000) req.destroy();
    });
    req.on('end', () => {
      try { resolve(JSON.parse(data || '{}')); } catch { resolve(null); }
    });
  });
}

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

// ---- api routes ----
async function handleApi(req, res, pathname) {
  const body = req.method === 'GET' || req.method === 'DELETE'
    ? {}
    : (await readBody(req) || {});

  if (pathname === '/api/contact' && req.method === 'POST') {
    const limit = rateLimit('contact:' + clientIp(req), { max: 5, windowMs: 60_000 });
    if (!limit.allowed) {
      return sendJson(res, 429, { error: 'Too many messages. Please try again shortly.' });
    }

    const result = validateContact(body);
    if (result.isBot) return sendJson(res, 200, { ok: true });
    if (!result.valid) {
      return sendJson(res, 400, { error: 'Please check the form.', fields: result.errors });
    }

    messages.unshift({
      id: nextId++,
      name: result.values.name,
      email: result.values.email,
      subject: result.values.subject,
      message: result.values.message,
      is_read: false,
      created_at: new Date().toISOString(),
    });
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === '/api/admin/login' && req.method === 'POST') {
    const limit = rateLimit('login:' + clientIp(req), { max: 8, windowMs: 15 * 60_000 });
    if (!limit.allowed) {
      return sendJson(res, 429, { error: 'Too many attempts. Try again later.' });
    }

    if (!body.password || body.password.length > 200) {
      return sendJson(res, 401, { error: 'Incorrect password' });
    }

    let ok = false;
    try { ok = verifyPassword(body.password); } catch (e) {
      console.error('login config error:', e.message);
      return sendJson(res, 500, { error: 'Login is not configured yet.' });
    }
    if (!ok) return sendJson(res, 401, { error: 'Incorrect password' });

    console.log('  [login] success');
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': buildCookie() });
  }

  if (pathname === '/api/admin/logout' && req.method === 'POST') {
    return sendJson(res, 200, { ok: true }, {
      'Set-Cookie': 'sg_admin=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0',
    });
  }

  if (pathname === '/api/admin/messages') {
    const cookies = parseCookies(req.headers.cookie);
    if (!isAuthenticated({ cookies })) {
      return sendJson(res, 401, { error: 'Not authenticated' });
    }

    if (req.method === 'GET') {
      return sendJson(res, 200, { messages, total: messages.length, limit: 50, offset: 0 });
    }

    if (req.method === 'PATCH') {
      const msg = messages.find((m) => m.id === Number(body.id));
      if (!msg) return sendJson(res, 400, { error: 'Message not found' });
      msg.is_read = body.isRead === true;
      return sendJson(res, 200, { ok: true, id: msg.id, isRead: msg.is_read });
    }

    if (req.method === 'DELETE') {
      const url = new URL(req.url, 'http://localhost');
      const id = Number(url.searchParams.get('id'));
      const before = messages.length;
      messages = messages.filter((m) => m.id !== id);
      if (messages.length === before) return sendJson(res, 400, { error: 'Message not found' });
      return sendJson(res, 200, { ok: true, id });
    }
  }

  return sendJson(res, 404, { error: 'Unknown API route' });
}

function buildCookie() {
  const exp = Date.now() + 1000 * 60 * 60 * 8;
  const payload = Buffer.from(JSON.stringify({ exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', process.env.SESSION_SECRET)
    .update(payload).digest('base64url');
  return `sg_admin=${payload}.${sig}; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800`;
}

// ---- static files ----
const PUBLIC_FILES = new Set([
  '/output/pdf/Sainik-Ghosh-Resume.pdf',
  '/portfolio.css', '/case.js', '/index.html', '/admin.html', '/style.css', '/app.js', '/admin.js',
  '/robots.txt', '/sitemap.xml', '/contact.js', '/port1.jpg', '/google54e2507a54b9aa41.html',
]);

for (const folder of ['icons', 'projects']) {
  for (const file of fs.readdirSync(path.join(ROOT, 'media', folder))) {
    if (/^[a-z0-9]+\.(svg|webp|png)$/.test(file)) PUBLIC_FILES.add('/media/' + folder + '/' + file);
  }
}
for (let i = 1; i <= 192; i++) {
  PUBLIC_FILES.add('/media/wide/' + i + '.webp');
  PUBLIC_FILES.add('/media/small/' + i + '.webp');
}

const routes = new Set(require('./scripts/projects.js').map(({ slug }) => '/projects/' + slug));
for (const route of routes) PUBLIC_FILES.add(route + '.html');

function serveStatic(req, res, pathname) {
  if (routes.has(pathname)) pathname += '.html';
  if (pathname === '/') pathname = '/index.html';
  if (pathname === '/admin') pathname = '/admin.html';
  const frame = /^\/video_frames_png\/frame_(\d{6})\.png$/.exec(pathname);
  if (!PUBLIC_FILES.has(pathname) && !(frame && +frame[1] >= 1 && +frame[1] <= 192)) {
    res.writeHead(404);
    return res.end('Not found');
  }

  const full = path.join(ROOT, pathname);
  // Reject symlinks in both the filename and its parent directory.
  try {
    if (fs.realpathSync(full) !== full) throw new Error('Unexpected path');
  } catch {
    res.writeHead(404);
    return res.end('Not found');
  }
  fs.readFile(full, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end('<h1>404</h1><p>Not found. Try <a href="/">the site</a>.</p>');
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(full).toLowerCase()] || 'application/octet-stream' });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  const pathname = req.url.split('?', 1)[0];

  if (pathname.startsWith('/api/')) {
    handleApi(req, res, pathname).catch((e) => {
      console.error('api error:', e);
      sendJson(res, 500, { error: 'Server error' });
    });
    return;
  }

  serveStatic(req, res, pathname);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('');
  console.log('  Local preview running\n');
  console.log('    Site   http://127.0.0.1:' + PORT);
  console.log('    Inbox  http://127.0.0.1:' + PORT + '/admin.html');
  console.log('  Inbox starts empty. Messages are in memory and reset on stop.');
  console.log('  (SEED_DEMO=1 node dev-server.js to add a sample row)');
  console.log('  Press Ctrl+C to stop.\n');
});
