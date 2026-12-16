// Conversation logic for the Telegram flow: keeps one draft per chat, applies edit commands, builds the caption.
// No AI: plain rules. server.js calls handleChat() and supplies split() and render().

const fs = require('fs');
const photos = require('./photos');
const path = require('path');

const NAMED = {
  beige: '#F1E6D3', cream: '#F7F0E3', sand: '#E8D9BF', white: '#FFFFFF', black: '#111111', brown: '#5B3A22',
  'burnt orange': '#C4561B', 'rose gold': '#B76E79', rose: '#C97B84', blush: '#F7E6E1', orange: '#E8742A', terracotta: '#C4561B', rust: '#B7410E', mustard: '#D49A1F', olive: '#6B7A3A',
  green: '#2F7D4F', 'dark green': '#1F4D36', teal: '#0B7A75', navy: '#13203A', blue: '#2F5FA8', red: '#B3261E', pink: '#D86A8C', purple: '#6B4FA3', grey: '#6B6B6B', gray: '#6B6B6B',
};
const ICON_NAMES = ['mail', 'folder', 'doc', 'calendar', 'clock', 'check', 'shield', 'receipt', 'coins', 'bell', 'users', 'chart', 'lock', 'sliders', 'search', 'chat', 'bolt', 'sync', 'target', 'phone', 'warning', 'scale', 'building', 'list', 'arrow'];
const SIZE_NAMES = ['portrait', 'square', 'story'];
const DESIGN_NAMES = ['classic', 'minimal', 'cartoon', 'bold', 'pixel', 'terminal', 'sunset', 'lilac'];
const THEME_NAMES = ['dark', 'light', 'teal', 'sand', 'terracotta'];
const TTL = 24 * 3600 * 1000;

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const HELP = `<b>How to edit before rendering</b>
<code>ok</code> render the slides
<code>3: New title | New body text</code> change slide 3 (without the | it changes the main text only)
<code>delete 4</code> remove slide 4
<code>move 5 to 2</code> reorder
<code>add after 3: Title | Body</code> insert a slide
<code>add after 3: stat Track record | 28,000+ = in volume ; 200 = users</code> big numbers
<code>add after 3: note Quote text | Source</code> sticky-note quote
<code>add after 3: awards Trophies | 1st place / Event name ; Grant / Programme</code> star list
<code>sticker 1 name right</code> put a cut-out picture (transparent PNG) on a slide: left, right or center, add big or small (<code>sticker 1 off</code> removes it)
<code>photo 1 name</code> use a photo from the photos folder as the background (add <code>light</code> for a bright version: <code>photo 1 name light</code>; <code>photo 1 off</code> removes it, <code>photos</code> lists them)
<code>icon 3 bell</code> pick an icon (${ICON_NAMES.join(', ')})
<code>bg beige</code> and <code>accent burnt orange</code> change colours (a name or #RRGGBB)
<code>style?</code> (or <code>recommend</code>) suggests the best design for this post
<code>design cartoon</code> change the whole look: classic, minimal, cartoon, bold, pixel, terminal, sunset or lilac (<code>theme reset</code> uses that design's own colours)
<code>style a</code> to <code>style f</code>, a style name, or <code>style random</code> (a sonwailabs default, b beigerose, c blushorange, d rosegold, e espresso, f terracotta)
<code>sizes portrait square story</code> choose sizes (or <code>sizes all</code>)
<code>cancel</code> drop this draft
Send a new full post at any time to start again.`;

// ---------- draft storage ----------
function makeStore(dir) {
  const file = dir ? path.join(dir, 'drafts.json') : null;
  let data = {};
  try { if (file && fs.existsSync(file)) data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { data = {}; }
  const save = () => { try { if (file) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, JSON.stringify(data)); } } catch (e) { console.error('could not save drafts:', e.message); } };
  return {
    get(id) { const d = data[id]; if (d && Date.now() - d.updated > TTL) { delete data[id]; save(); return null; } return d || null; },
    set(id, d) { d.updated = Date.now(); data[id] = d; save(); },
    del(id) { delete data[id]; save(); },
  };
}

// ---------- caption ----------
const TAGS = [
  [/automat|workflow|repeat/i, '#automation'], [/\bai\b|artificial/i, '#AI'], [/law|legal|solicitor|attorney|matter/i, '#legaltech'],
  [/crm|client record|enquir|intake/i, '#CRM'], [/small (business|firm)|team/i, '#smallbusiness'], [/invoice|billing|time entr/i, '#billing'],
  [/deadline|calendar|reminder/i, '#productivity'], [/email|inbox/i, '#email'], [/privacy|confidential|security|audit/i, '#dataprivacy'],
];
function makeCaption(post) {
  const lines = post.replace(/\r/g, '').split('\n');
  let n = 0;
  while (n < lines.length && /^\s*(style|sizes?|theme|bg|background|ink|text|muted|accent|line)\s*:/i.test(lines[n])) n++;
  let body = lines.slice(n).join('\n').trim();
  body = body.replace(/\s*\{icon:\s*[a-z]+\}/gi, '');
  const sig = /^(ann chisom sokwue|ai automation engineer|annchisom\.com)/i;
  const blocks = body.split(/\n\s*\n/).map((b) => b.split('\n').filter((l) => !sig.test(l.trim()) && !/^(#\w+\s*)+$/.test(l.trim())).join('\n').trim()).filter(Boolean);
  body = blocks.join('\n\n').trim();
  const tags = ['#sonwailabs'];
  TAGS.forEach(([re, t]) => { if (tags.length < 6 && re.test(body) && !tags.includes(t)) tags.push(t); });
  const tail = '\n\n' + tags.join(' ');
  if (body.length + tail.length > 2200) body = body.slice(0, 2200 - tail.length - 1).replace(/\s+\S*$/, '') + '…';
  return body + tail;
}


// ---------- design recommender (plain rules, no AI) ----------
// Scores each design from simple signals in the post, then explains the top two.
function recommendDesigns(post) {
  const t = post.replace(/^\s*(style|design|sizes?|theme|bg|background|ink|text|muted|accent|line)\s*:.*$/gim, '').trim();
  const words = t.split(/\s+/).filter(Boolean).length || 1;
  const lines = t.split('\n').map((l) => l.trim()).filter(Boolean);
  const avgLine = words / Math.max(lines.length, 1);
  const stats = (t.match(/\d[\d,.]*\s*(%|x|k|hours?|hrs?|days?|weeks?|minutes?|clients?|leads?|users?)|[$£€₦]\s?\d/gi) || []).length;
  const first = (t.match(/\b(i|i'm|i've|my|me)\b/gi) || []).length / words;
  const hot = /\b(stop|never|myth|wrong|unpopular|truth|nobody|most (people|businesses)|not ready|mistake)/i.test(t);
  const fun = /(!|\blol\b|\bfun\b|\bimagine\b|\bwhat if\b)/i.test(t);
  const how = /(^|\n)\s*(\d+[.)]|step\s*\d|[-•*])\s/i.test(t) || /\b(how to|steps?|checklist|framework)\b/i.test(t);
  const tech = /\b(n8n|api|agent|workflow|crm|automation|code|stack|build|built|launch)/i.test(t);
  const sc = { classic: 2, minimal: 0, cartoon: 0, bold: 0, pixel: 0, terminal: 0, sunset: 0, lilac: 0 };
  const why = { classic: [], minimal: [], cartoon: [], bold: [], pixel: [], terminal: [], sunset: [], lilac: [] };
  const add = (d, n, r) => { sc[d] += n; why[d].push(r); };
  if (how) { add('classic', 3, 'it reads like steps or a how-to, which suits the clean numbered layout'); add('terminal', 2, 'steps look good as a command-line style list'); add('bold', 1, 'numbered points stand out in large type'); }
  if (stats >= 2) { add('pixel', 3, 'it has numbers worth showing big'); add('bold', 2, 'strong numbers hit hard in big caps'); }
  if (first > 0.04) { add('pixel', 2, 'it is a first-person story, and the pixel look feels personal'); add('minimal', 2, 'a calm first-person voice reads well with plenty of space'); }
  if (hot) { add('bold', 3, 'it is a strong opinion, which suits loud, high-contrast slides'); }
  if (fun) { add('cartoon', 3, 'the tone is playful'); add('sunset', 2, 'a warm, friendly tone suits the sunset colours'); }
  if (first > 0.03 && !tech) add('sunset', 2, 'a personal, warm story suits the sunset look');
  if (how || stats >= 1) add('lilac', 2, 'clear points and numbers pop on the lilac sticker look');
  if (tech) { add('terminal', 2, 'it is about automation and building, which suits the terminal look'); add('pixel', 1, 'it is about building tech'); add('classic', 1, 'it is about a professional service'); }
  if (words < 90 || avgLine < 9) { add('minimal', 2, 'it is short and punchy, so it can breathe'); add('bold', 1, 'short lines look good in big type'); }
  if (words > 220) { add('classic', 2, 'it is long, and the classic layout fits more text'); sc.cartoon -= 1; sc.bold -= 1; }
  const ranked = Object.keys(sc).sort((a, b) => sc[b] - sc[a]);
  return ranked.slice(0, 2).map((d) => ({ design: d, reason: why[d][0] || 'a safe, readable default' }));
}
function recommendText(post) {
  const [a, b] = recommendDesigns(post);
  return `<b>Style suggestion</b>\n1. <code>design ${a.design}</code>, because ${esc(a.reason)}.\n2. <code>design ${b.design}</code>, because ${esc(b.reason)}.\n\nReply with one of the commands above, or <code>ok</code> to render as it is.`;
}

// ---------- preview ----------
const label = (s) => s.title || s.text || (s.items || []).join(', ') || '';
function preview(d, header) {
  const sl = d.slides.slides;
  const m = d.slides.meta || {};
  const rows = sl.map((s, i) => {
    const kind = s.layout === 'content' ? '' : ` (${s.layout})`;
    const body = s.layout === 'quote' ? '' : (s.text || s.subtitle || (s.items || []).join('; ') || '');
    return `<b>${i + 1}.</b>${kind} ${esc(s.layout === 'quote' ? s.text : s.title)}${body ? `\n     <i>${esc(body.length > 140 ? body.slice(0, 137) + '...' : body)}</i>` : ''}`;
  });
  const info = `Design: ${esc(m.design || 'classic')} · colours: ${esc(m.theme || (m.colors ? 'custom' : 'design default'))} · sizes: ${(m.sizes || ['portrait']).join(', ')} · ${sl.length} slides`;
  const notes = (d.notes || []).length ? '\n\n⚠ ' + d.notes.map(esc).join('\n⚠ ') : '';
  return `${header ? header + '\n\n' : ''}${rows.join('\n')}\n\n${info}${notes}\n\nReply <code>ok</code> to render, or edit (<code>help</code> shows how).`;
}

// ---------- commands ----------
const toHex = (v) => { v = v.trim().toLowerCase(); return /^#[0-9a-f]{6}$/.test(v) ? v.toUpperCase() : (NAMED[v] || null); };
const num = (x, n) => { const k = parseInt(x, 10); return k >= 1 && k <= n ? k - 1 : -1; };

function editSlide(s, text) {
  const [a, ...rest] = text.split('|');
  const first = a.trim(), second = rest.join('|').trim();
  const hasBody = rest.length > 0;
  switch (s.layout) {
    case 'quote': s.text = text.replace(/\s*\|\s*/g, ' ').trim(); break;
    case 'cover': s.title = first; if (hasBody) s.subtitle = second; break;
    case 'list': s.title = first; if (hasBody) s.items = second.split(/\s*;\s*/).filter(Boolean); break;
    default:
      if (hasBody) { s.title = first; s.text = second; }
      else if (s.title) s.title = first; else s.text = first;
  }
}

async function handleChat(b, deps) {
  const chatId = String(b.chatId || 'default');
  const text = String(b.text || '').trim();
  if (!text) return { action: 'message', text: 'Send me the full post you want turned into a carousel.' };
  const store = deps.store;
  let d = store.get(chatId);
  const low = text.toLowerCase();
  let m;

  const reply = (head) => { store.set(chatId, d); return { action: 'message', text: preview(d, head) }; };
  const fail = (t) => ({ action: 'message', text: esc(t) + '\n\nSend <code>help</code> to see the commands.' });

  if (d) {
    if (low === 'help' || low === '/help') return { action: 'message', text: HELP };
    if (['cancel', 'stop', 'discard'].includes(low)) { store.del(chatId); return { action: 'message', text: 'Draft dropped. Send a new post whenever you are ready.' }; }
    if (['ok', 'render', 'go', 'yes', 'done', 'looks good'].includes(low)) {
      const out = await deps.render(d.slides);
      store.del(chatId);
      const sl = d.slides.slides;
      return {
        action: 'render', images: out.images, pdf: out.pdf, notes: out.notes,
        caption: makeCaption(d.post),
        history: { date: new Date().toISOString().slice(0, 10), title: label(sl[0]).slice(0, 120), slides: sl.length, sizes: (d.slides.meta.sizes || ['portrait']).join(','), style: d.styleName || d.slides.meta.theme || 'dark' },
      };
    }
    const sl = d.slides.slides, meta = d.slides.meta;
    if (low === 'photos') { const l = photos.list(); return { action: 'message', text: l.length ? '<b>Photos</b>\n' + l.map((f) => esc(f)).join('\n') + '\n\nUse <code>photo 1 name</code> to set one as slide 1\'s background.' : 'No photos yet. Add .jpg or .png files to the photos folder on the server.' }; }
    if ((m = text.match(/^photo\s+(\d+)\s+(.+)$/i))) {
      const i = num(m[1], sl.length); if (i < 0) return fail('There is no slide ' + m[1] + '.');
      if (/^(off|none|remove)$/i.test(m[2].trim())) { delete sl[i].photo; return reply(`Photo removed from slide ${i + 1}.`); }
      const light = /\s+light$/i.test(m[2]);
      const f = photos.find(m[2].replace(/\s+(light|dark)$/i, '').trim()); if (!f) return fail('I cannot find that photo. Send "photos" to see what is available.');
      sl[i].photo = f; if (light) sl[i].photoStyle = 'light'; else delete sl[i].photoStyle;
      return reply(`Slide ${i + 1} now has ${f} as its ${light ? 'light ' : ''}background.`);
    }
    if ((m = text.match(/^sticker\s+(\d+)\s+(.+)$/i))) {
      const i = num(m[1], sl.length); if (i < 0) return fail('There is no slide ' + m[1] + '.');
      if (/^(off|none|remove)$/i.test(m[2].trim())) { delete sl[i].sticker; delete sl[i].stickerPos; delete sl[i].stickerSize; return reply(`Sticker removed from slide ${i + 1}.`); }
      let rest = m[2].trim(), pos = null, size = null, w;
      while ((w = rest.match(/\s+(left|right|center|big|small)$/i))) { const v = w[1].toLowerCase(); if (v === 'big' || v === 'small') size = size || v; else pos = pos || v; rest = rest.slice(0, w.index).trim(); }
      const f = photos.find(rest); if (!f) return fail('I cannot find that sticker. Send "photos" to see what is available.');
      sl[i].sticker = f; if (pos) sl[i].stickerPos = pos === 'center' ? 'c' : pos === 'left' ? 'l' : 'r'; if (size) sl[i].stickerSize = size;
      return reply(`Slide ${i + 1} now has the sticker ${f}.`);
    }
    if ((m = low.match(/^delete\s+(\d+)$/))) {
      const i = num(m[1], sl.length); if (i < 0) return fail('There is no slide ' + m[1] + '.');
      if (sl.length === 1) return fail('You cannot delete the only slide.');
      sl.splice(i, 1); return reply(`Slide ${i + 1} deleted.`);
    }
    if ((m = low.match(/^move\s+(\d+)\s+to\s+(\d+)$/))) {
      const i = num(m[1], sl.length), j = num(m[2], sl.length); if (i < 0 || j < 0) return fail('Slide numbers must be between 1 and ' + sl.length + '.');
      sl.splice(j, 0, sl.splice(i, 1)[0]); return reply(`Moved slide ${i + 1} to position ${j + 1}.`);
    }
    if ((m = low.match(/^icon\s+(\d+)\s+([a-z]+)$/))) {
      const i = num(m[1], sl.length); if (i < 0) return fail('There is no slide ' + m[1] + '.');
      if (!ICON_NAMES.includes(m[2])) return fail('Unknown icon. Choose from: ' + ICON_NAMES.join(', '));
      sl[i].icon = m[2]; return reply(`Slide ${i + 1} now uses the ${m[2]} icon.`);
    }
    if ((m = text.match(/^add\s+after\s+(\d+)\s*:\s*([\s\S]+)$/i))) {
      const i = num(m[1], sl.length); if (i < 0) return fail('There is no slide ' + m[1] + '.');
      if (sl.length >= 20) return fail('That is the maximum of 20 slides.');
      const kind = m[2].match(/^(stat|note|awards)\s+([\s\S]+)$/i);
      if (kind) {
        const parts = kind[2].split('|').map((x) => x.trim());
        const type = kind[1].toLowerCase();
        let slide;
        if (type === 'stat') slide = { layout: 'stat', title: parts[0], stats: parts.slice(1).join('|').split(/\s*;\s*/).filter(Boolean).map((x) => { const [v, ...l] = x.split('='); return { value: v.trim(), label: l.join('=').trim() }; }) };
        else if (type === 'note') slide = { layout: 'note', text: parts[0], by: parts[1] || '' };
        else slide = { layout: 'awards', title: parts[0], items: parts.slice(1).join('|').split(/\s*;\s*/).filter(Boolean).map((x) => x.replace(/\s*\/\s*/, ' | ')) };
        sl.splice(i + 1, 0, slide);
        return reply(`Added a ${type} slide after ${i + 1}.`);
      }
      const [t, ...r] = m[2].split('|');
      sl.splice(i + 1, 0, { layout: 'content', title: t.trim(), text: r.join('|').trim() });
      return reply(`Added a slide after ${i + 1}.`);
    }
    if ((m = low.match(/^(bg|background|accent)\s+(.+)$/))) {
      const hex = toHex(m[2]); if (!hex) return fail('Unknown colour. Use a name like beige or burnt orange, or a code like #C4561B.');
      meta.colors = Object.assign({}, meta.colors, { [m[1] === 'accent' ? 'accent' : 'bg']: hex });
      return reply(`${m[1] === 'accent' ? 'Accent' : 'Background'} set.`);
    }
    if (/^(style\s*\?|styles?\s+(help|suggest|recommend)|recommend|suggest|which style\??)$/.test(low)) return { action: 'message', text: recommendText(d.post) };
    if ((m = low.match(/^design\s+([a-z]+)$/))) {
      if (!DESIGN_NAMES.includes(m[1])) return fail('Designs: ' + DESIGN_NAMES.join(', '));
      meta.design = m[1]; return reply('Design set to ' + m[1] + '.');
    }
    if (/^(theme|colou?rs?)\s+reset$/.test(low)) { delete meta.theme; delete meta.colors; return reply("Colours reset to the design's own."); }
    if ((m = low.match(/^theme\s+([a-z]+)$/))) {
      if (!THEME_NAMES.includes(m[1])) return fail('Themes: ' + THEME_NAMES.join(', '));
      meta.theme = m[1]; delete meta.colors; return reply('Theme set to ' + m[1] + '.');
    }
    if ((m = low.match(/^style\s+(\S+)$/))) {
      const names = Object.keys(deps.styles).filter((k) => k !== '_default');
      const key = m[1] === 'random' ? names[Math.floor(Math.random() * names.length)] : ('abcdef'.indexOf(m[1]) >= 0 && m[1].length === 1 ? names['abcdef'.indexOf(m[1])] : m[1]);
      const st = key !== '_default' && deps.styles[key]; if (!st) return fail('Unknown style. Saved styles: ' + (Object.keys(deps.styles).filter((k) => k !== '_default').join(', ') || 'none'));
      meta.theme = st.theme || meta.theme; if (st.colors) meta.colors = Object.assign({}, st.colors); if (st.handle) meta.handle = st.handle; if (st.sizes) meta.sizes = st.sizes; if (st.design) meta.design = st.design;
      d.styleName = key; return reply('Style ' + key + ' loaded.');
    }
    if ((m = low.match(/^sizes?\s+(.+)$/))) {
      const v = /\ball\b/.test(m[1]) ? SIZE_NAMES : m[1].split(/[\s,]+/).filter((x) => SIZE_NAMES.includes(x));
      if (!v.length) return fail('Sizes: portrait, square, story, or all.');
      meta.sizes = Array.from(new Set(v)); return reply('Sizes set to ' + meta.sizes.join(', ') + '.');
    }
    if ((m = text.match(/^(\d+)\s*:\s*([\s\S]+)$/))) {
      const i = num(m[1], sl.length); if (i < 0) return fail('There is no slide ' + m[1] + '.');
      editSlide(sl[i], m[2]); return reply(`Slide ${i + 1} updated.`);
    }
    // Anything short and single-line that did not match is a typo, not a new post.
    if (text.length < 60 && !text.includes('\n')) return fail('I did not understand "' + text.slice(0, 40) + '".');
  } else if (['ok', 'render', 'help', '/help', '/start', 'cancel'].includes(low)) {
    return { action: 'message', text: low.includes('help') || low === '/start' ? 'Send me a full post and I will turn it into carousel slides. Start the post with <code>style: sonwailabs</code> for your saved look, and <code>sizes: all</code> for portrait, square and story.' : 'There is no draft yet. Send me a full post first.' };
  }

  // A new post.
  const { slides, notes } = await deps.split(text);
  d = { post: text, slides, notes, styleName: (text.match(/^\s*style\s*:\s*(\S+)/im) || [])[1] || null };
  const wantsAuto = /^\s*(style|design)\s*:\s*(auto|\?|recommend)\s*$/im.test(text);
  if (wantsAuto) { const top = recommendDesigns(text)[0]; d.slides.meta = Object.assign({}, d.slides.meta, { design: top.design }); d.styleName = null; return reply(`Here is how I split your post. I picked the ${top.design} design because ${top.reason}. Send <code>style?</code> for another option.`); }
  return reply('Here is how I split your post. Not sure about the look? Send <code>style?</code> for a suggestion.');
}

module.exports = { handleChat, makeStore, makeCaption, esc, recommendDesigns };
