// Photo backgrounds. Put .jpg/.png/.webp files in ./photos (or PHOTOS_DIR, or DATA_DIR/photos).
// Slides refer to them by file name only, so nothing outside that folder can be read.
const fs = require('fs');
const path = require('path');
const EXT = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const dir = () => process.env.PHOTOS_DIR || (process.env.DATA_DIR ? path.join(process.env.DATA_DIR, 'photos') : path.join(__dirname, 'photos'));
const list = () => { try { return fs.readdirSync(dir()).filter((f) => EXT[path.extname(f).toLowerCase()]).sort(); } catch { return []; } };
// Accepts a name with or without extension, any case. Returns the real file name or null.
const find = (name) => {
  const n = path.basename(String(name || '')).toLowerCase();
  const all = list();
  return all.find((f) => f.toLowerCase() === n) || all.find((f) => path.parse(f).name.toLowerCase() === n) || null;
};
const dataUri = (name) => {
  const f = find(name); if (!f) return null;
  const file = path.join(dir(), f);
  if (fs.statSync(file).size > 8e6) return null; // keep renders fast
  return `data:${EXT[path.extname(f).toLowerCase()]};base64,${fs.readFileSync(file).toString('base64')}`;
};
module.exports = { dir, list, find, dataUri };
