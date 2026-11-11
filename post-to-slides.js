// Turns a full post (plain text) into slides.json using plain rules, no AI.
// Usage: node post-to-slides.js post.txt [slides.json] [--handle @name] [--cta "Title"] [--button "Text"] [--theme dark]

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const flag = (name, def) => { const i = args.indexOf('--' + name); if (i < 0) return def; const v = args[i + 1]; args.splice(i, 2); return v; };
const handle = flag('handle', '@sonwailabs');
const ctaTitle = flag('cta', 'Want this for your business?');
const ctaText = flag('cta-text', 'Send me one task your team repeats every week.');
const button = flag('button', 'Message me');
const theme = flag('theme', null);
const input = path.resolve(args[0] || 'post.txt');
const output = path.resolve(args[1] || 'slides.json');

const MAX_BODY = 230;   // characters that fit comfortably on one slide
const MAX_TITLE = 70;

let raw = fs.readFileSync(input, 'utf8').replace(/\r/g, '').trim();

// Optional colour lines at the very top of the post, for example:
//   theme: sand
//   bg: beige
//   accent: burnt orange
// Names or #RRGGBB both work. Only bg and accent are needed.
const NAMED = {
  beige: '#F1E6D3', cream: '#F7F0E3', sand: '#E8D9BF', white: '#FFFFFF', black: '#111111', brown: '#5B3A22',
  'burnt orange': '#C4561B', orange: '#E8742A', terracotta: '#C4561B', rust: '#B7410E', mustard: '#D49A1F', olive: '#6B7A3A',
  green: '#2F7D4F', 'dark green': '#1F4D36', teal: '#0B7A75', navy: '#13203A', blue: '#2F5FA8', red: '#B3261E', pink: '#D86A8C', purple: '#6B4FA3', 'rose gold': '#B76E79', rose: '#C97B84', blush: '#F7E6E1', grey: '#6B6B6B', gray: '#6B6B6B',
};
const colours = {};
let headerTheme = null;
let headerSizes = null;
let headerDesign = null;
let style = null;
// Style names, plus letters a to f (the order in the colour sheet) and "random".
const resolveStyle = (v) => { const names = Object.keys(STYLES).filter((k) => k !== '_default'); if (v === 'random') return names[Math.floor(Math.random() * names.length)]; const i = 'abcdef'.indexOf(v); if (v.length === 1 && i >= 0 && names[i]) return names[i]; return names.includes(v) ? v : null; };
const STYLES = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'styles.json'), 'utf8')); } catch { return {}; } })();
{
  const lines = raw.split('\n');
  let n = 0;
  while (n < lines.length) {
    const m = lines[n].match(/^\s*(style|design|sizes?|theme|bg|background|ink|text|muted|accent|line)\s*:\s*(.+?)\s*$/i);
    if (!m) break;
    const key = m[1].toLowerCase(), val = m[2].toLowerCase();
    if (key === 'style') {
      const key = resolveStyle(val); if (key) style = STYLES[key]; else console.log('Note: unknown style "' + m[2] + '". Saved styles: ' + Object.keys(STYLES).filter((k) => k !== '_default').join(', '));
    } else if (key === 'size' || key === 'sizes') {
      headerSizes = val.split(/[\s,]+/).filter((x) => ['portrait', 'square', 'story'].includes(x));
      if (/\ball\b/.test(val)) headerSizes = ['portrait', 'square', 'story'];
    } else if (key === 'design') {
      if (['classic', 'minimal', 'cartoon', 'bold'].includes(val)) headerDesign = val; else console.log('Note: unknown design "' + m[2] + '". Designs: classic, minimal, cartoon, bold.');
    } else if (key === 'theme') headerTheme = val;
    else {
      const hex = /^#[0-9a-f]{6}$/.test(val) ? val.toUpperCase() : NAMED[val];
      if (hex) colours[{ background: 'bg', text: 'ink' }[key] || key] = hex;
      else console.log('Note: unknown colour "' + m[2] + '", use a #RRGGBB code or a name like beige or burnt orange.');
    }
    n++;
  }
  if (n) raw = lines.slice(n).join('\n').trim();
}

// With no style, theme or colours given, use the default saved style (beige and burnt orange).
if (!style && !headerTheme && !theme && !Object.keys(colours).length && STYLES[STYLES._default]) style = STYLES[STYLES._default];

// Drop the signature lines and any trailing hashtags line.
let blocks = raw.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
const isSignature = (b) => /^(ann chisom sokwue|ai automation engineer|annchisom\.com)/i.test(b.split('\n')[0]);
blocks = blocks.filter((b) => !isSignature(b) && !/^(#\w+\s*)+$/.test(b));

const smart = (s) => s.replace(/"([^"]*)"/g, '\u201C$1\u201D').replace(/(\w)'(\w)/g, '$1\u2019$2').replace(/'/g, '\u2019');
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const unstray = (x) => { x = x.replace(/^[\u201D\u2019]+\s*/, ''); const q = (x.match(/"/g) || []).length; return q % 2 ? x.replace(/"/g, '') : x; };
const clean = (s) => smart(unstray(s.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim()));
const sentences = (s) => (clean(s).match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) || [clean(s)]).map((x) => x.trim()).filter(Boolean);
const isBullet = (l) => /^(\s*[-•*]\s+|\s*\d+[.)]\s+)/.test(l);
const stripBullet = (l) => l.replace(/^(\s*[-•*]\s+|\s*\d+[.)]\s+)/, '').replace(/^["\u201C\u201D]\s*/, '').trim();

const slides = [];
const notes = [];

// 1. Cover from the first block.
let first = blocks.shift();
let coverIcon = null;
if (first) { const m = first.match(/\s*\{icon:\s*([a-z]+)\}\s*/i); if (m) { coverIcon = m[1].toLowerCase(); first = first.replace(m[0], ' ').trim(); } }
if (!first) { console.error('Post is empty'); process.exit(1); }
{
  const ss = sentences(first);
  let title = ss[0];
  let rest = ss.slice(1).join(' ');
  if (title.length > 110) { notes.push('Cover title is long, so it will be small. Consider a shorter first sentence.'); }
  slides.push({ icon: coverIcon || undefined, layout: 'cover', kicker: '', title: clean(title).replace(/[.]$/, ''), subtitle: rest.length && rest.length <= 120 ? rest : '' });
  if (rest.length > 120) blocks.unshift(rest);
}

// 2. Body blocks.
let counter = 0;
// Optional icon tag anywhere in a bullet or paragraph, for example: Deadlines: alerts go out {icon: bell}
const tagRe = /\s*\{icon:\s*([a-z]+)\}\s*/i;
let pendingIcon = null;
const push = (sl) => { if (pendingIcon && !sl.icon) { sl.icon = pendingIcon; pendingIcon = null; } slides.push(sl); };
for (let bi = 0; bi < blocks.length; bi++) {
  const block = blocks[bi];
  const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
  const lineIcons = lines.map((l) => { const m = l.match(tagRe); return m ? m[1].toLowerCase() : null; });
  for (let q = 0; q < lines.length; q++) lines[q] = lines[q].replace(tagRe, ' ').trim();
  pendingIcon = lines.length && (lines.every(isBullet) || (lines.length >= 2 && lines.every((l) => /^["\u201C\u201D]?[A-Za-z][^:]{1,38}:\s+\S/.test(l)))) ? null : (lineIcons.find(Boolean) || null);

  // Bullet blocks
  // Lines like "Label: text" count as a list even without bullet marks.
  const plainList = lines.length >= 2 && lines.every((l) => /^["\u201C\u201D]?[A-Za-z][^:]{1,38}:\s+\S/.test(l));
  if (lines.length && (lines.every(isBullet) || plainList)) {
    const items = lines.map(stripBullet).map(clean);
    const labelled = items.every((it) => /^[^:]{2,40}:\s+\S/.test(it));
    const short = items.every((it) => it.length <= 70);
    if (labelled) {
      items.forEach((it, k) => {
        const [label, ...r] = it.split(':');
        counter += 1;
        push({ layout: 'content', number: String(counter).padStart(2, '0'), title: cap(label.trim()), text: cap(r.join(':').trim()), icon: lineIcons[k] || undefined });
      });
    } else if (short) {
      // Group into list slides of at most 5 items.
      for (let i = 0; i < items.length; i += 5) {
        push({ layout: 'list', kicker: '', title: 'More examples', items: items.slice(i, i + 5) });
      }
    } else {
      items.forEach((it) => {
        const ss = sentences(it);
        const t = ss[0].replace(/[.]$/, '');
        const rest = ss.slice(1).join(' ');
        if (it.length <= MAX_BODY) {
          counter += 1;
          // Split a long item at the first comma or " so " into a title and text when it has no sentence break.
          if (!rest && it.length > MAX_TITLE) {
            const cut = it.search(/[,;]| so | and | because /);
            push(cut > 20 && cut < MAX_TITLE ? { layout: 'content', number: String(counter).padStart(2, '0'), title: it.slice(0, cut).trim(), text: it.slice(cut).replace(/^[,;]\s*/, '').trim() } : { layout: 'content', number: String(counter).padStart(2, '0'), title: '', text: it });
          } else push({ layout: 'content', number: String(counter).padStart(2, '0'), title: t, text: rest });
        } else {
          notes.push('A bullet is too long for one slide and was shortened: "' + it.slice(0, 50) + '..."');
          push({ layout: 'content', title: it.slice(0, MAX_TITLE), text: '' });
        }
      });
    }
    continue;
  }

  // Paragraph blocks
  const text = clean(lines.join(' '));
  const lead = /:$/.test(text);
  if (text.length <= 90 && !lead) {
    push({ layout: 'quote', text, by: '', theme: 'teal' });
    continue;
  }
  if (text.length <= MAX_BODY) {
    const ss = sentences(text);
    if (ss.length === 1) push({ layout: 'content', title: ss[0].replace(/[.:]$/, ''), text: '' });
    else push({ layout: 'content', title: ss[0].replace(/[.]$/, ''), text: ss.slice(1).join(' ') });
    continue;
  }
  // Long paragraph: chunk by sentences.
  let chunk = [];
  const flush = () => {
    if (!chunk.length) return;
    const joined = clean(chunk.join(' '));
    push(joined.length <= 110 ? { layout: 'content', title: joined.replace(/[.]$/, ''), text: '' } : { layout: 'content', text: joined });
    chunk = [];
  };
  for (const s of sentences(text)) {
    if (clean(chunk.concat(s).join(' ')).length > MAX_BODY) flush();
    chunk.push(s);
  }
  flush();
}

// 3. Call to action.
const cta = style ? { title: style.ctaTitle || ctaTitle, text: style.ctaText || ctaText, button: style.button || button } : { title: ctaTitle, text: ctaText, button };
slides.push({ layout: 'cta', title: cta.title, text: cta.text, button: cta.button, theme: 'light' });

if (slides.length > 10) notes.push(`There are ${slides.length} slides. Eight to ten reads best, so consider trimming the post.`);
slides.forEach((s) => { if (s.layout === 'content' && !s.title) delete s.title; });

const meta = { handle: style && style.handle && !args.includes('--handle') ? style.handle : handle, };
const th = headerTheme || (style && style.theme) || theme; if (th) meta.theme = th;
const dz = headerDesign || (style && style.design); if (dz) meta.design = dz;

if (style && style.colors && !headerTheme) meta.colors = Object.assign({}, style.colors);
if (Object.keys(colours).length) meta.colors = Object.assign(meta.colors || {}, colours);
const sz = headerSizes && headerSizes.length ? headerSizes : (style && style.sizes);
if (sz && sz.length) meta.sizes = sz;
fs.writeFileSync(output, JSON.stringify({ meta, slides }, null, 2));
console.log(`Wrote ${slides.length} slides to ${output}`);
notes.forEach((n) => console.log('Note: ' + n));
