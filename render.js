// Carousel renderer.
// Usage: node render.js [slides.json] [outDir] [--sizes portrait,square,story] [--no-pdf]
// Writes outDir/<size>/slide-01.png ... for each size, and outDir/carousel.pdf (a vector PDF of the first size,
// ready to upload to LinkedIn as a document carousel).

const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { pickIcon, svg } = require('./icons');
const photos = require('./photos');

const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf('--' + name); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
const bool = (name) => { const i = args.indexOf('--' + name); if (i < 0) return false; args.splice(i, 1); return true; };
const sizesFlag = flag('sizes');
const noPdf = bool('no-pdf');
const INPUT = path.resolve(args[0] || path.join(__dirname, 'slides.json'));
const OUT = path.resolve(args[1] || path.join(__dirname, 'out'));

// portrait: Instagram and LinkedIn feed. square: works everywhere. story: Instagram and WhatsApp stories (top and bottom kept clear of the app buttons).
const SIZES = {
  portrait: { w: 1080, h: 1350, top: 96, bottom: 0 },
  square: { w: 1080, h: 1080, top: 72, bottom: 0 },
  story: { w: 1080, h: 1920, top: 240, bottom: 220 },
};

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
// Allow **bold** inside body text, everything else stays escaped.
const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>');

// Fonts: files in ./fonts named like Brand-400.otf, Brand-700.woff2 are embedded automatically (.woff2, .otf or .ttf).
// The pixel design looks for Pixel-500.ttf (Pixelify Sans, OFL) and falls back to a monospace font without it.
function fontFaces() {
  const dir = path.join(__dirname, 'fonts');
  if (!fs.existsSync(dir)) return '';
  const fmt = { '.woff2': ['font/woff2', 'woff2'], '.otf': ['font/otf', 'opentype'], '.ttf': ['font/ttf', 'truetype'] };
  return fs.readdirSync(dir).filter((f) => fmt[path.extname(f).toLowerCase()]).map((f) => {
    const ext = path.extname(f).toLowerCase();
    const m = f.match(/-(\d{3})\.[a-z0-9]+$/i);
    const weight = m ? m[1] : '400';
    const family = (f.match(/^([A-Za-z]+)-/) || [])[1] || 'Brand'; // Brand-700.otf -> 'Brand', Pixel-500.ttf -> 'Pixel'
    const b64 = fs.readFileSync(path.join(dir, f)).toString('base64');
    return `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:${fmt[ext][0]};base64,${b64}) format('${fmt[ext][1]}')}`;
  }).join('\n');
}

const THEMES = {
  dark:  { bg: '#0F1B33', ink: '#F2F5FA', muted: '#9FB0CC', accent: '#4DC2BB', accentInk: '#06211F', line: '#26375A' },
  light: { bg: '#F4F6F9', ink: '#13203A', muted: '#566178', accent: '#0B7A75', accentInk: '#FFFFFF', line: '#D5DCE6' },
  teal:  { bg: '#0B7A75', ink: '#FFFFFF', muted: '#CDEBE8', accent: '#13203A', accentInk: '#FFFFFF', line: '#3A9B96' },
  sand:  { bg: '#F3E9DA', ink: '#2B1D12', muted: '#7A6652', accent: '#C4561B', accentInk: '#FFFFFF', line: '#DCCDB5' },
  terracotta: { bg: '#C4561B', ink: '#FFF6EA', muted: '#F3D3B8', accent: '#2B1D12', accentInk: '#FFF6EA', line: '#D98056' },
};

// Custom colours: any of bg, ink, muted, accent, accentInk, line as #RRGGBB, set in meta.colors or on a slide.
// Only bg and accent are needed; the rest are worked out so the text stays readable.
const HEX = /^#[0-9a-fA-F]{6}$/;
const lum = (h) => {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const mix = (a, b, t) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
function resolveTheme(name, ...overrides) {
  const given = {};
  overrides.forEach((o) => { if (o && typeof o === 'object') ['bg', 'ink', 'muted', 'accent', 'accentInk', 'line'].forEach((k) => { if (HEX.test(o[k])) given[k] = o[k]; }); });
  const t = Object.assign({}, THEMES[name] || THEMES.dark, given);
  if (given.bg && !given.ink) t.ink = lum(t.bg) > 0.4 ? '#1F1710' : '#F6F1EA';
  if (given.bg && !given.muted) t.muted = mix(t.ink, t.bg, 0.4);
  if (given.bg && !given.line) t.line = mix(t.bg, t.ink, 0.15);
  if (given.accent && !given.accentInk) t.accentInk = lum(t.accent) > 0.4 ? '#1F1710' : '#FFFFFF';
  return t;
}


// Designs change the look of the slides, not just the colours. Pick one with meta.design (or "design: cartoon" in a post).
// palette: used when no theme or colours were chosen. alt: used for quote and closing slides. k: text size factor.
const DESIGNS = {
  classic: { k: 1 },
  minimal: {
    k: 0.9,
    palette: { bg: '#FAFAF7', ink: '#141414', muted: '#767672', accent: '#141414', accentInk: '#FFFFFF', line: '#DEDED8' },
  },
  cartoon: {
    k: 0.92,
    palette: { bg: '#FFD84D', ink: '#161616', muted: '#4B3F12', accent: '#FF5A5F', accentInk: '#FFFFFF', line: '#161616' },
    alt: { bg: '#7AD7F0', ink: '#161616', muted: '#17404D', accent: '#FF5A5F', accentInk: '#FFFFFF', line: '#161616' },
  },
  bold: {
    k: 0.88,
    palette: { bg: '#111111', ink: '#FFFFFF', muted: '#A8A8A8', accent: '#C6FF3D', accentInk: '#111111', line: '#333333' },
    alt: { bg: '#C6FF3D', ink: '#111111', muted: '#33400F', accent: '#111111', accentInk: '#C6FF3D', line: '#111111' },
  },
  pixel: {
    k: 0.92,
    palette: { bg: '#4A72D9', ink: '#FFFFFF', muted: '#F2F5FF', accent: '#F28FC8', accentInk: '#161618', line: '#4A72D9' },
    alt: { bg: '#161618', ink: '#F6EDD9', muted: '#D8CFBB', accent: '#F28FC8', accentInk: '#161618', line: '#161618' },
  },
  sunset: {
    k: 0.94,
    palette: { bg: '#E4572E', ink: '#FFF4E6', muted: '#FFE3C7', accent: '#FFD27A', accentInk: '#3B1B3F', line: '#FFD27A' },
    alt: { bg: '#3B1B3F', ink: '#FFF4E6', muted: '#E9CFE0', accent: '#FFD27A', accentInk: '#3B1B3F', line: '#6A3A6E' },
  },
  lilac: {
    k: 0.92,
    palette: { bg: '#CDB8F5', ink: '#1D1433', muted: '#3F3260', accent: '#C8F25C', accentInk: '#1D1433', line: '#1D1433' },
    alt: { bg: '#1D1433', ink: '#F3ECFF', muted: '#C9B9EC', accent: '#C8F25C', accentInk: '#1D1433', line: '#46386B' },
  },
  terminal: {
    k: 0.9,
    palette: { bg: '#0D1511', ink: '#E6F7EC', muted: '#8DB59D', accent: '#5CF2A0', accentInk: '#0D1511', line: '#23402F' },
    alt: { bg: '#5CF2A0', ink: '#0D1511', muted: '#1F4A33', accent: '#0D1511', accentInk: '#5CF2A0', line: '#0D1511' },
  },
};
const DESIGN_CSS = `
.stk{position:absolute;bottom:160px;z-index:2;height:34%;width:auto;max-width:70%;object-fit:contain;filter:drop-shadow(6px 0 0 #fff) drop-shadow(-6px 0 0 #fff) drop-shadow(0 6px 0 #fff) drop-shadow(0 -6px 0 #fff) drop-shadow(0 14px 22px rgba(0,0,0,.28))}
.stk.r{right:40px}.stk.l{left:40px}.stk.c{left:50%;transform:translateX(-50%)}
.stk.big{height:46%;max-width:80%}.stk.small{height:26%}
.has-sticker .body{justify-content:flex-start;padding-top:20px}
.ph{position:absolute;inset:0;z-index:0;background-size:cover;background-position:center;filter:grayscale(1) contrast(1.05)}
.ph::after{content:'';position:absolute;inset:0;background:linear-gradient(180deg,rgba(10,10,12,.62) 0%,rgba(10,10,12,.22) 45%,rgba(10,10,12,.7) 100%)}
.has-photo-light .ph{filter:none}
.has-photo-light .ph::after{background:linear-gradient(180deg,rgba(250,250,247,.55) 0%,rgba(250,250,247,.2) 45%,rgba(250,250,247,.5) 100%)}
.has-photo-light .foot{border-top-color:rgba(20,20,20,.25)}
.has-photo .bar{background:#F28FC8}
.has-photo .body{justify-content:flex-start;padding-top:20px}
.has-photo .wm{display:none}
.has-photo .foot{border-top-color:rgba(246,237,217,.35)}
.stats{display:flex;flex-direction:column;gap:34px}
.stat .v{font-family:'Pixel','Brand',ui-monospace,monospace;font-weight:500;font-size:150px;line-height:1;letter-spacing:-.02em;color:var(--ink)}
.stat .l{font-size:40px;color:var(--muted);margin-top:6px}
.note{align-self:flex-start;background:#F6EDD9;color:#161618;padding:56px 56px 48px;transform:rotate(-2deg);box-shadow:0 14px 30px rgba(0,0,0,.3);max-width:860px}
.note .q{font-size:60px;line-height:1.15;font-weight:600;letter-spacing:-.02em}
.note .src{font-family:ui-monospace,'Courier New',monospace;font-size:28px;color:#5a5448;margin-top:28px}
.note .qm{color:#F28FC8;font-size:120px;line-height:.6;height:60px;font-weight:700}
.awards{list-style:none;display:flex;flex-direction:column;gap:30px}
.awards li{display:grid;grid-template-columns:64px 1fr;gap:26px;align-items:center}
.awards svg{color:var(--accent)}
.awards .nm{font-size:46px;font-weight:500;line-height:1.1;letter-spacing:-.02em}
.awards .sb{font-family:ui-monospace,'Courier New',monospace;font-size:28px;color:var(--muted);margin-top:4px}
.d-sunset{background-image:radial-gradient(circle at 105% 108%,rgba(255,210,122,.55) 0 22%,rgba(255,210,122,.22) 22% 34%,transparent 34%)}
.d-sunset .bar{height:14px;border-radius:0 8px 8px 0}
.d-sunset .title,.d-sunset .quote,.d-sunset .num{font-weight:800;letter-spacing:-.03em;line-height:1.04}
.d-sunset .kicker{background:var(--accent);color:var(--accentInk);align-self:flex-start;padding:6px 22px;border-radius:999px;letter-spacing:.06em}
.d-sunset .badge{border-radius:50%}
.d-sunset .items .dot{background:var(--accent);color:var(--accentInk)}
.d-sunset .btn{border-radius:999px;font-weight:800}
.d-sunset .text strong{background:var(--accent);color:var(--accentInk);padding:0 10px;border-radius:10px}
.d-sunset .swipe{background:var(--accent);color:var(--accentInk);border-radius:999px;padding:8px 24px;font-weight:700}
.d-sunset .foot{border-top:none}
.d-sunset .wm{opacity:.12;color:var(--accentInk)}
.d-sunset .stat .v,.d-sunset .awards .nm{color:var(--ink)}
.d-sunset .note{background:#FFF4E6;color:#3B1B3F;border-radius:28px;transform:rotate(-1.5deg)}
.d-lilac{border:0}
.d-lilac .bar,.d-lilac .wm{display:none}
.d-lilac .title,.d-lilac .quote,.d-lilac .num{font-weight:800;letter-spacing:-.035em;line-height:1.02}
.d-lilac .kicker{background:var(--accent);color:var(--accentInk);align-self:flex-start;padding:6px 20px;border:4px solid var(--ink);box-shadow:6px 6px 0 var(--ink);transform:rotate(-2deg);letter-spacing:.04em}
.d-lilac .badge{border-radius:0;border:5px solid var(--ink);box-shadow:8px 8px 0 var(--ink);background:var(--accent);color:var(--accentInk)}
.d-lilac .items .dot{border-radius:0;border:4px solid var(--ink);background:var(--accent);color:var(--accentInk);box-shadow:4px 4px 0 var(--ink)}
.d-lilac .btn{border-radius:0;border:5px solid var(--ink);box-shadow:8px 8px 0 var(--ink);font-weight:800}
.d-lilac .text strong{background:var(--accent);color:var(--accentInk);padding:0 8px}
.d-lilac .foot{border-top:5px solid var(--ink)}
.d-lilac .foot .brand,.d-lilac .foot{color:var(--ink)}
.d-lilac .swipe{background:var(--accent);color:var(--accentInk);border:4px solid var(--ink);padding:4px 18px;transform:rotate(-2deg);font-weight:800}
.d-lilac .note{background:#fff;border:6px solid var(--ink);box-shadow:12px 12px 0 var(--ink);transform:rotate(-1deg)}
.d-lilac .stat .v{color:var(--ink)}
.d-terminal{background-image:repeating-linear-gradient(0deg,rgba(92,242,160,.045) 0 2px,transparent 2px 6px)}
.d-terminal .bar,.d-terminal .wm{display:none}
.d-terminal .title,.d-terminal .num,.d-terminal .chip,.d-terminal .quote{font-family:'Pixel','Brand',ui-monospace,'Courier New',monospace;font-weight:500;letter-spacing:-.01em;line-height:1.05}
.d-terminal .title::before{content:'> ';color:var(--accent)}
.d-terminal .kicker,.d-terminal .text,.d-terminal .sub,.d-terminal .items li,.d-terminal .by,.d-terminal .btn,.d-terminal .foot{font-family:ui-monospace,'Courier New',monospace}
.d-terminal .kicker{text-transform:none;letter-spacing:0;color:var(--accent)}
.d-terminal .kicker::before{content:'$ '}
.d-terminal .text,.d-terminal .items li{font-weight:400}
.d-terminal .text strong{color:var(--accent);background:none}
.d-terminal .badge{border-radius:0;background:transparent;color:var(--accent);border:4px solid var(--accent)}
.d-terminal .items .dot{border-radius:0;background:transparent;color:var(--accent);border:3px solid var(--accent);font-family:ui-monospace,monospace}
.d-terminal .btn{border-radius:0;font-weight:700;box-shadow:8px 8px 0 rgba(92,242,160,.3)}
.d-terminal .mark{color:var(--accent);font-family:ui-monospace,monospace}
.d-terminal .foot{border-top:3px dashed var(--line);color:var(--muted)}
.d-terminal .swipe{color:var(--accent);font-weight:700}
.d-terminal .stat .v,.d-terminal .awards .nm{color:var(--accent)}
.d-terminal .note{background:#E6F7EC;border:4px solid var(--accent);transform:none}
.d-pixel .bar,.d-pixel .wm{display:none}
.d-pixel .title,.d-pixel .num,.d-pixel .chip{font-family:'Pixel','Brand',ui-monospace,'Courier New',monospace;font-weight:500;letter-spacing:-.01em;line-height:1.02}
.d-pixel .title{color:var(--ink)}
.d-pixel.has-photo-light .title,.d-pixel.has-photo-light .stat .v{color:var(--ink)}
.d-pixel.has-photo-light .text strong{color:var(--ink);background:rgba(184,50,111,.18)}
.d-pixel .kicker{font-family:ui-monospace,'Courier New',monospace;text-transform:none;letter-spacing:0;color:var(--muted)}
.d-pixel .badge{border-radius:0;box-shadow:6px 6px 0 rgba(0,0,0,.35)}
.d-pixel .text,.d-pixel .sub,.d-pixel .items li{font-weight:500}
.d-pixel .text strong{color:var(--ink);background:color-mix(in srgb,var(--ink) 16%,transparent);padding:0 8px}
.d-pixel .items .dot{border-radius:0;background:var(--accent);color:var(--accentInk)}
.d-pixel .btn{border-radius:0;font-weight:600}
.d-pixel .foot{border-top:none;justify-content:center;position:relative}
.d-pixel .foot .brand{position:absolute;left:0;font-weight:500;color:var(--muted)}
.d-pixel .swipe{background:var(--accent);color:var(--accentInk);font-size:34px;font-weight:500;padding:6px 20px;letter-spacing:-.01em}
.d-pixel .swipe::before{content:'{ '}.d-pixel .swipe::after{content:' }'}
.d-pixel .foot>span:last-child:not(.swipe){background:var(--accent);color:var(--accentInk);font-size:34px;padding:6px 20px}
`+`
.d-minimal .bar,.d-minimal .badge,.d-minimal .wm{display:none}
.d-minimal .body{gap:30px}
.d-minimal .top{justify-content:flex-start}
.d-minimal .chip{font-size:34px;letter-spacing:.1em;color:var(--muted);font-weight:600}
.d-minimal .title{font-weight:600;letter-spacing:-.035em;line-height:1.06}
.d-minimal .kicker{color:var(--muted)}
.d-minimal .text,.d-minimal .sub{color:var(--muted)}
.d-minimal .text strong{color:var(--ink);border-bottom:4px solid var(--ink)}
.d-minimal .quote{font-weight:500;letter-spacing:-.02em}
.d-minimal .mark{color:var(--ink)}
.d-minimal .items .dot{background:transparent;color:var(--ink);border:3px solid var(--ink)}
.d-minimal .btn{background:var(--ink);color:var(--bg);border-radius:0;font-weight:600}
.d-minimal .foot{border-top:1px solid var(--line)}
.d-minimal .swipe{color:var(--muted)}

.d-cartoon{border:16px solid var(--ink);background-image:radial-gradient(rgba(0,0,0,.09) 3px,transparent 3.5px);background-size:38px 38px}
.d-cartoon .bar{display:none}
.d-cartoon .badge{border-radius:50%;border:7px solid var(--ink);box-shadow:9px 9px 0 var(--ink);transform:rotate(-7deg)}
.d-cartoon .title{font-weight:800;letter-spacing:-.025em}
.d-cartoon .title,.d-cartoon .quote{text-shadow:4px 4px 0 rgba(255,255,255,.55)}
.d-cartoon .chip{background:#fff;color:var(--ink);border:6px solid var(--ink);border-radius:999px;padding:4px 26px;box-shadow:6px 6px 0 var(--ink)}
.d-cartoon .num{-webkit-text-stroke:6px var(--ink);color:var(--accent)}
.d-cartoon .text strong{background:#fff;color:var(--ink);padding:0 10px;border-radius:10px}
.d-cartoon .items .dot{border:6px solid var(--ink);box-shadow:5px 5px 0 var(--ink)}
.d-cartoon .btn{border:7px solid var(--ink);border-radius:999px;box-shadow:9px 9px 0 var(--ink);font-weight:800}
.d-cartoon .mark{-webkit-text-stroke:5px var(--ink)}
.d-cartoon .wm{opacity:.18;color:var(--ink)}
.d-cartoon .foot{border-top:6px dashed var(--ink)}
.d-cartoon .foot,.d-cartoon .by{color:var(--ink)}
.d-cartoon .kicker{color:var(--ink);background:#fff;border:5px solid var(--ink);border-radius:999px;padding:4px 22px;align-self:flex-start}

.d-bold .bar{height:22px}
.d-bold .badge{border-radius:0;box-shadow:none}
.d-bold .title{font-weight:800;text-transform:uppercase;letter-spacing:-.03em;line-height:1.02}
.d-bold .quote{font-weight:800;text-transform:uppercase;letter-spacing:-.02em}
.d-bold .num{font-size:220px}
.d-bold .chip{font-size:64px;color:var(--accent);font-weight:800}
.d-bold .text{font-weight:500}
.d-bold .text strong{background:var(--accent);color:var(--accentInk);padding:0 8px}
.d-bold .items .dot{border-radius:0}
.d-bold .btn{border-radius:0;font-weight:800;text-transform:uppercase}
.d-bold .wm{opacity:.1}
.d-bold .foot{border-top:4px solid var(--accent)}
`;

// Colours come in as CSS variables on each slide, so one stylesheet serves every slide, theme and size.
const CSS = (z) => `
${fontFaces()}
*{box-sizing:border-box;margin:0;padding:0}
@page{size:${z.w}px ${z.h}px;margin:0}
html,body{background:#888;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font-family:'Brand','Inter',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;-webkit-font-smoothing:antialiased}
.slide{position:relative;overflow:hidden;width:${z.w}px;height:${z.h}px;padding:${z.top}px 88px ${z.bottom}px;display:flex;flex-direction:column;background:var(--bg);color:var(--ink);break-after:page}
.slide:last-child{break-after:auto}
.bar{position:absolute;left:0;top:0;height:10px;background:var(--accent)}
.body{position:relative;z-index:1;flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:36px;padding-bottom:40px}
.kicker{font-size:30px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--accent)}
.title{font-weight:700;line-height:1.08;letter-spacing:-.02em;font-size:96px;text-wrap:balance}
.sub{font-size:52px;line-height:1.35;color:var(--muted);max-width:860px}
.text{font-size:56px;line-height:1.38;color:var(--ink);max-width:904px}
.text strong{color:var(--accent);font-weight:700}
.num{font-size:150px;font-weight:700;line-height:1;color:var(--accent);letter-spacing:-.04em}
.items{list-style:none;display:flex;flex-direction:column;gap:26px;margin-top:8px}
.items li{display:grid;grid-template-columns:72px 1fr;gap:28px;align-items:center;font-size:52px;line-height:1.25}
.items .dot{width:72px;height:72px;border-radius:50%;background:var(--accent);color:var(--accentInk);display:grid;place-items:center;font-size:34px;font-weight:700}
.quote{font-size:68px;line-height:1.2;font-weight:600;letter-spacing:-.01em;text-wrap:balance}
.mark{font-size:220px;line-height:.6;color:var(--accent);font-weight:700;height:110px}
.by{font-size:34px;color:var(--muted)}
.btn{display:inline-block;align-self:flex-start;background:var(--accent);color:var(--accentInk);font-weight:700;font-size:40px;padding:26px 44px;border-radius:18px}
.top{display:flex;align-items:center;justify-content:space-between;gap:24px}
.badge{width:128px;height:128px;border-radius:34px;background:var(--accent);color:var(--accentInk);display:grid;place-items:center;flex:none}
.badge.sm{width:104px;height:104px;border-radius:28px}
.chip{font-size:44px;font-weight:700;color:var(--muted);letter-spacing:-.02em}
.wm{position:absolute;right:-150px;bottom:${70 + z.bottom}px;width:600px;height:600px;color:var(--accent);opacity:.08;z-index:0;pointer-events:none}
.foot{position:relative;z-index:1;height:140px;flex:none;display:flex;align-items:center;justify-content:space-between;border-top:2px solid var(--line);font-size:30px;color:var(--muted)}
.foot .brand{font-weight:600;color:var(--ink)}
.swipe{font-size:30px;color:var(--accent);font-weight:600}
${DESIGN_CSS}
`;

function layout(s, i, n, meta) {
  const dName = DESIGNS[meta.design] ? meta.design : 'classic';
  const design = DESIGNS[dName];
  const own = design.palette && !meta.theme && !meta.colors && !s.colors;
  const photoUri = s.photo ? photos.dataUri(s.photo) : null;
  const stkUri = s.sticker ? photos.dataUri(s.sticker) : null;
  const stkCls = ['r','l','c'].includes(s.stickerPos) ? s.stickerPos : 'r';
  const lightPhoto = !!photoUri && s.photoStyle === 'light';
  const mini = (meta.design === 'minimal');
  const photoTheme = lightPhoto
    ? { bg: '#FAFAF7', ink: '#141414', muted: '#3A3A38', accent: mini ? '#141414' : '#B8326F', accentInk: '#FFFFFF', line: '#141414' }
    : { bg: '#161618', ink: '#F6EDD9', muted: '#E4DAC4', accent: mini ? '#FFFFFF' : '#F28FC8', accentInk: '#161618', line: '#F6EDD9' };
  const theme = photoUri ? photoTheme : own ? resolveTheme('dark', s.theme ? (design.alt || design.palette) : design.palette) : resolveTheme(s.theme || meta.theme || 'dark', meta.colors, s.colors);
  const K = design.k;
  const dm = (v) => Math.round(v * K);
  const vars = `--bg:${theme.bg};--ink:${theme.ink};--muted:${theme.muted};--accent:${theme.accent};--accentInk:${theme.accentInk};--line:${theme.line}`;
  const brand = esc(meta.handle || meta.brand || '');
  const page = `${i + 1} / ${n}`;
  const last = i === n - 1;
  const icons = meta.icons !== false;
  const ic = icons ? pickIcon(s) : null;
  const badge = (cls) => (ic ? `<div class="badge ${cls || ''}">${svg(ic, cls === 'sm' ? 60 : 72)}</div>` : '');
  const watermark = ic ? `<div class="wm">${svg(ic, 600)}</div>` : '';
  let inner = '';
  switch (s.layout) {
    case 'cover':
      inner = `${badge()}${s.kicker ? `<div class="kicker">${esc(s.kicker)}</div>` : ''}
        <div class="title fit" data-max="${dm(124)}" data-min="${dm(64)}">${esc(s.title)}</div>
        ${s.subtitle ? `<div class="sub">${esc(s.subtitle)}</div>` : ''}`;
      break;
    case 'list':
      inner = `${badge('sm')}${s.kicker ? `<div class="kicker">${esc(s.kicker)}</div>` : ''}
        <div class="title fit" data-max="${dm(96)}" data-min="${dm(52)}">${esc(s.title)}</div>
        <ul class="items">${(s.items || []).map((it, k) => `<li><span class="dot">${k + 1}</span><span>${rich(it)}</span></li>`).join('')}</ul>`;
      break;
    case 'quote':
      inner = `<div class="mark">&ldquo;</div>
        <div class="quote fit" data-max="${dm(76)}" data-min="${dm(44)}">${esc(s.text)}</div>
        ${s.by ? `<div class="by">${esc(s.by)}</div>` : ''}`;
      break;
    case 'stat':
      inner = `${s.title ? `<div class="title fit" data-max="${dm(96)}" data-min="${dm(52)}">${esc(s.title)}</div>` : ''}
        <div class="stats">${(s.stats || []).slice(0, 3).map((t) => `<div class="stat"><div class="v">${esc(t.value)}</div><div class="l">${esc(t.label || '')}</div></div>`).join('')}</div>`;
      break;
    case 'note':
      inner = `<div class="note"><div class="qm">&ldquo;</div><div class="q fit" data-max="${dm(60)}" data-min="${dm(36)}">${esc(s.text)}</div>${s.by ? `<div class="src">${esc(s.by)}</div>` : ''}</div>`;
      break;
    case 'awards':
      inner = `${s.title ? `<div class="title fit" data-max="${dm(96)}" data-min="${dm(52)}">${esc(s.title)}</div>` : ''}
        <ul class="awards">${(s.items || []).slice(0, 6).map((it) => { const [a, b] = String(it).split('|'); return `<li>${svg('star', 56)}<div><div class="nm">${esc((a || '').trim())}</div>${b ? `<div class="sb">${esc(b.trim())}</div>` : ''}</div></li>`; }).join('')}</ul>`;
      break;
    case 'cta':
      inner = `${badge()}<div class="title fit" data-max="${dm(96)}" data-min="${dm(56)}">${esc(s.title)}</div>
        ${s.text ? `<div class="text fit" data-max="${dm(56)}" data-min="${dm(34)}">${rich(s.text)}</div>` : ''}
        ${s.button ? `<div class="btn">${esc(s.button)}</div>` : ''}`;
      break;
    default: // content
      inner = `${ic ? `<div class="top">${badge()}${s.number ? `<div class="chip">${esc(s.number)}</div>` : ''}</div>` : (s.number ? `<div class="num">${esc(s.number)}</div>` : (s.kicker ? `<div class="kicker">${esc(s.kicker)}</div>` : ''))}
        ${s.title ? `<div class="title fit" data-max="${dm(108)}" data-min="${dm(56)}">${esc(s.title)}</div>` : ''}
        ${s.text ? `<div class="text fit" data-max="${dm(56)}" data-min="${dm(34)}">${rich(s.text)}</div>` : ''}`;
  }
  return `<section class="slide d-${dName}${photoUri ? ' has-photo' : ''}${lightPhoto ? ' has-photo-light' : ''}${stkUri ? ' has-sticker' : ''}" style="${vars}">
    ${photoUri ? `<div class="ph" style="background-image:url(${photoUri})"></div>` : ''}
    <div class="bar" style="width:${Math.round(((i + 1) / n) * 100)}%"></div>
    ${s.layout === 'quote' || s.layout === 'cover' || s.layout === 'cta' ? watermark : ''}
    <div class="body">${inner}</div>
    ${stkUri ? `<img class="stk ${stkCls}${s.stickerSize === 'big' ? ' big' : s.stickerSize === 'small' ? ' small' : ''}" src="${stkUri}">` : ''}
    <div class="foot"><span class="brand">${brand}</span>${last ? `<span>${page}</span>` : `<span class="swipe">${page} &nbsp;Swipe &rarr;</span>`}</div>
  </section>`;
}

// Shrinks the text on each slide until it fits. Returns the slide numbers that still overflow.
async function fitAll(page) {
  return page.evaluate(() => {
    const bad = [];
    document.querySelectorAll('.slide').forEach((slide, idx) => {
      const body = slide.querySelector('.body');
      const fits = () => body.scrollHeight <= body.clientHeight + 1;
      const state = Array.from(slide.querySelectorAll('.fit')).map((el) => {
        const max = parseFloat(el.dataset.max || getComputedStyle(el).fontSize);
        el.style.fontSize = max + 'px';
        return { el, size: max, min: parseFloat(el.dataset.min || 36) };
      });
      while (!fits() && state.some((s) => s.size > s.min)) {
        state.forEach((s) => { if (s.size > s.min) { s.size -= 2; s.el.style.fontSize = s.size + 'px'; } });
      }
      if (!fits()) bad.push(idx + 1);
    });
    return bad;
  });
}

(async () => {
  const data = JSON.parse(fs.readFileSync(INPUT, 'utf8'));
  const meta = data.meta || {};
  const slides = data.slides || [];
  if (!slides.length) throw new Error('slides.json has no slides');
  const wanted = (sizesFlag ? sizesFlag.split(',') : (Array.isArray(meta.sizes) && meta.sizes.length ? meta.sizes : ['portrait']))
    .map((x) => x.trim().toLowerCase()).filter((x) => SIZES[x]);
  const sizes = wanted.length ? Array.from(new Set(wanted)) : ['portrait'];
  fs.mkdirSync(OUT, { recursive: true });

  const browser = await chromium.launch();
  const warnings = [];
  for (let zi = 0; zi < sizes.length; zi++) {
    const name = sizes[zi], z = SIZES[name];
    const ctx = await browser.newContext({ viewport: { width: z.w, height: z.h }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>${CSS(z)}</style></head><body>${slides.map((s, i) => layout(s, i, slides.length, meta)).join('')}</body></html>`;
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts && document.fonts.ready);
    (await fitAll(page)).forEach((n) => warnings.push(`Slide ${n} (${name}): text is too long, shorten it`));

    const dir = path.join(OUT, name);
    fs.mkdirSync(dir, { recursive: true });
    const count = await page.locator('.slide').count();
    for (let i = 0; i < count; i++) {
      const file = path.join(dir, `slide-${String(i + 1).padStart(2, '0')}.png`);
      await page.locator('.slide').nth(i).screenshot({ path: file });
      console.log('wrote', file);
    }
    if (zi === 0 && !noPdf) {
      const pdf = path.join(OUT, 'carousel.pdf');
      await page.pdf({ path: pdf, width: z.w + 'px', height: z.h + 'px', printBackground: true, preferCSSPageSize: true });
      console.log('wrote', pdf);
    }
    await ctx.close();
  }
  await browser.close();
  if (warnings.length) { console.warn('\nWARNINGS:\n' + warnings.join('\n')); process.exitCode = 2; }
})().catch((e) => { console.error(e); process.exit(1); });
