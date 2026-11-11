// Small HTTP wrapper so n8n can call the renderer.
// Start: API_KEY=yourlongsecret node server.js   (listens on 127.0.0.1:3100 by default)
//
// POST /split   { "post": "full post text", "handle": "@sonwailabs", "cta": "...", "button": "..." }
//               -> { "slides": { meta, slides:[...] }, "notes": [...] }
// POST /render  { "slides": { meta, slides:[...] } }   or   { "post": "...", ...options }
//               -> { "count": 8, "images": ["<base64 png>", ...], "files": [{size,name,b64}], "pdf": "<base64>", "notes": [...] }
// POST /chat    { "chatId": "123", "text": "post or edit command" }
//               -> { action: "message", text } or { action: "render", images:[{size,name,b64}], pdf, caption, history, notes }
// Env: API_KEY, HOST, PORT, DATA_DIR (where drafts are kept between messages)
// GET  /health  -> { "ok": true }
// Every request except /health needs the header:  x-api-key: <API_KEY>

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { handleChat, makeStore } = require('./chat');
const STYLES = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'styles.json'), 'utf8')); } catch { return {}; } })();
const store = makeStore(process.env.DATA_DIR || null);

const PORT = Number(process.env.PORT || 3100);
const HOST = process.env.HOST || '127.0.0.1';
const API_KEY = process.env.API_KEY;
if (!API_KEY || API_KEY.length < 16) { console.error('Set API_KEY to a secret of at least 16 characters.'); process.exit(1); }

const run = (file, args) => new Promise((resolve, reject) => {
  execFile('node', [path.join(__dirname, file), ...args], { timeout: 120000 }, (err, stdout, stderr) => {
    // render.js exits with 2 when text still overflowed; that is a warning, not a failure.
    if (err && err.code !== 2) return reject(new Error((stderr || err.message).slice(0, 500)));
    resolve({ stdout, stderr });
  });
});

const optionArgs = (b) => {
  const a = [];
  const add = (flag, v) => { if (v) a.push('--' + flag, String(v).slice(0, 200)); };
  add('handle', b.handle); add('cta', b.cta); add('cta-text', b.ctaText); add('button', b.button);
  if (['dark', 'light', 'teal'].includes(b.theme)) add('theme', b.theme);
  return a;
};

async function split(b, dir) {
  if (typeof b.post !== 'string' || !b.post.trim()) throw Object.assign(new Error('post is required'), { status: 400 });
  if (b.post.length > 20000) throw Object.assign(new Error('post is too long'), { status: 400 });
  const postFile = path.join(dir, 'post.txt'), slidesFile = path.join(dir, 'slides.json');
  fs.writeFileSync(postFile, b.post);
  const { stdout } = await run('post-to-slides.js', [postFile, slidesFile, ...optionArgs(b)]);
  const notes = stdout.split('\n').filter((l) => l.startsWith('Note: ')).map((l) => l.slice(6));
  return { slides: JSON.parse(fs.readFileSync(slidesFile, 'utf8')), notes, slidesFile };
}

// Renders a slides object and returns { images: [{size,name,b64}], pdf, notes }.
async function renderSlides(slidesObj) {
  if (!slidesObj || !Array.isArray(slidesObj.slides) || !slidesObj.slides.length || slidesObj.slides.length > 20) throw Object.assign(new Error('slides must hold 1 to 20 slides'), { status: 400 });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'carousel-'));
  try {
    const slidesFile = path.join(dir, 'slides.json'), out = path.join(dir, 'out');
    fs.writeFileSync(slidesFile, JSON.stringify(slidesObj));
    const r = await run('render.js', [slidesFile, out]);
    const images = [];
    for (const size of fs.readdirSync(out).filter((f) => fs.statSync(path.join(out, f)).isDirectory()).sort()) {
      for (const f of fs.readdirSync(path.join(out, size)).filter((x) => x.endsWith('.png')).sort()) {
        images.push({ size, name: `${size}-${f}`, b64: fs.readFileSync(path.join(out, size, f)).toString('base64') });
      }
    }
    const pdfFile = path.join(out, 'carousel.pdf');
    return { images, pdf: fs.existsSync(pdfFile) ? fs.readFileSync(pdfFile).toString('base64') : null, notes: (r.stderr || '').split('\n').filter((l) => /^Slide \d+/.test(l)) };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, { ok: true });
  if (req.headers['x-api-key'] !== API_KEY) return send(res, 401, { error: 'unauthorized' });
  if (req.method !== 'POST' || !['/split', '/render', '/chat'].includes(url.pathname)) return send(res, 404, { error: 'not found' });

  let body = '';
  for await (const chunk of req) { body += chunk; if (body.length > 1e6) return send(res, 413, { error: 'body too large' }); }
  let b; try { b = JSON.parse(body || '{}'); } catch { return send(res, 400, { error: 'invalid JSON' }); }

  if (url.pathname === '/chat') {
    if (typeof b.text === 'string' && b.text.length > 20000) return send(res, 400, { error: 'text is too long' });
    try {
      const splitDeps = async (post) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'carousel-')); try { const r = await split({ post }, d); return { slides: r.slides, notes: r.notes }; } finally { fs.rmSync(d, { recursive: true, force: true }); } };
      return send(res, 200, await handleChat(b, { store, styles: STYLES, split: splitDeps, render: renderSlides }));
    } catch (e) { return send(res, e.status || 500, { error: e.message }); }
  }

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'carousel-'));
  try {
    if (url.pathname === '/split') {
      const { slides, notes } = await split(b, dir);
      return send(res, 200, { slides, notes });
    }
    let slidesFile, notes = [];
    if (b.slides) {
      if (!Array.isArray(b.slides.slides) || !b.slides.slides.length || b.slides.slides.length > 20) throw Object.assign(new Error('slides must hold 1 to 20 slides'), { status: 400 });
      slidesFile = path.join(dir, 'slides.json');
      fs.writeFileSync(slidesFile, JSON.stringify(b.slides));
    } else {
      ({ slidesFile, notes } = await split(b, dir));
    }
    const r = await renderSlides(JSON.parse(fs.readFileSync(slidesFile, 'utf8')));
    return send(res, 200, { count: r.images.length, images: r.images.map((i) => i.b64), files: r.images, pdf: r.pdf, notes: notes.concat(r.notes) });
  } catch (e) {
    return send(res, e.status || 500, { error: e.message });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function send(res, status, obj) {
  const s = JSON.stringify(obj);
  res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(s) });
  res.end(s);
}

http.createServer((req, res) => handle(req, res).catch((e) => send(res, 500, { error: e.message }))).listen(PORT, HOST, () => console.log(`carousel server on http://${HOST}:${PORT}`));
