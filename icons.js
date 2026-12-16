// Original line icons (24x24, drawn with strokes) and the keywords that pick one for a slide.
// Add your own: put a new name and its SVG shapes in ICONS, and keywords in RULES.
const ICONS = {
  star: '<path d="M12 3l2.8 5.8 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 3 1.1-6.2L3 9.7l6.2-.9z"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  doc: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  coins: '<circle cx="12" cy="12" r="9"/><path d="M14.5 9.5c-.5-1-1.5-1.5-2.5-1.5-1.5 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1 2-2.5 2c-1 0-2-.5-2.5-1.5M12 6v2M12 16v2"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14c2.5 0 4 2 4 4.5"/>',
  chart: '<path d="M4 20V4M4 20h16"/><path d="M8 16v-4M12 16V8M16 16v-6"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  sliders: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/>',
  bolt: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>',
  sync: '<path d="M20 11a8 8 0 0 0-14-4M4 5v4h4M4 13a8 8 0 0 0 14 4M20 19v-4h-4"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
  warning: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.5v.01"/>',
  scale: '<path d="M12 3v17M7 20h10M3 7h18"/><path d="M5 7l-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0z"/>',
  building: '<path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-5h6v5"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
  arrow: '<path d="M4 12h16M14 6l6 6-6 6"/>',
};

// First match wins, so put the more specific words first.
const RULES = [
  ['mail', /e-?mail|inbox|newsletter/],
  ['check', /approv|sign off|sign-off|confirm|verified|\bdone\b/],
  ['receipt', /invoice|billing|bill\b|expense|payment|refund|collection/],
  ['folder', /folder|watched|filed|filing/],
  ['calendar', /deadline|calendar|schedul|booking|appointment|renewal|key date|date/],
  ['coins', /cost|price|pricing|fee\b|budget|money|revenue|cheaper/],
  ['shield', /audit|secur|privacy|trail|complian|backup/],
  ['lock', /confidential|private|permission|access|role/],
  ['bell', /alert|reminder|notif|told|escalat/],
  ['clock', /\bhours?\b|minutes?|\btime\b|overdue|waiting|follow-?up/],
  ['sync', /sync|two-way|update/],
  ['chart', /report|summary|dashboard|metric|score|result|weekly/],
  ['users', /client|team|staff|customer|people|partner|owner/],
  ['phone', /\bcall\b|phone/],
  ['scale', /\blaw\b|legal|court|matter|solicitor|lawyer|attorney/],
  ['building', /\bfirm\b|company|office|business/],
  ['search', /search|find|lookup|match/],
  ['warning', /risk|warning|mistake|wrong|error|fail/],
  ['target', /lead|goal|enquir|focus/],
  ['doc', /document|contract|letter|template|form\b|record/],
  ['chat', /reply|chat|conversation|thread|message/],
  ['bolt', /fast|instant|speed|quick/],
  ['sliders', /rule|setting|automat|workflow|process|no ai/],
  ['list', /list|checklist|steps/],
];

function pickIcon(slide) {
  if (slide.icon && ICONS[slide.icon]) return slide.icon;
  const match = (t) => { t = (t || '').toLowerCase(); for (const [name, re] of RULES) if (re.test(t)) return name; return null; };
  // The title says what the slide is about, so it wins. Then the rest of the text.
  return match(slide.title) || match(slide.kicker) || match([slide.text, (slide.items || []).join(' ')].join(' ')) || 'bolt';
}

const svg = (name, size) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ICONS.bolt}</svg>`;

module.exports = { ICONS, pickIcon, svg };
