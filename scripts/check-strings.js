// Finds texts that would show an unfilled "{...}" part, in Arabic and English.
// 1) Every text has the same {names} in English and Arabic.
// 2) Every place that uses a text with {names} fills all of them (L.t('key', { name: ... })).
// 3) A text with {names} is never used without values.
// Usage: node scripts/check-strings.js <compiled dir with i18n.js>   (or no dir: reads the TypeScript text tables)
const fs = require('fs');
const path = require('path');

function loadTable(dir) {
  const Module = require('module');
  const orig = Module._load;
  Module._load = function (req, ...rest) {
    if (req === 'react-native') return { Platform: { OS: 'web' }, I18nManager: { isRTL: false } };
    return orig.call(this, req, ...rest);
  };
  const out = {};
  for (const f of ['i18n.js', 'strings.js', 'strings3.js', 'strings4.js', 'strings5.js', 'strings6.js', 'strings7.js', 'strings8.js', 'strings9.js', 'strings10.js', 'strings11.js', 'strings12.js', 'strings13.js', 'strings14.js']) {
    const m = require(path.join(dir, f));
    for (const k of ['S', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9', 'S10', 'S11', 'S12', 'S13', 'S14']) if (m[k]) Object.assign(out, m[k]);
  }
  return out;
}

const names = (s) => [...new Set((s.match(/\{([a-zA-Z]\w*)\}/g) || []).map((x) => x.slice(1, -1)))].sort();

/** Top-level keys of an object literal starting at text[i] === '{'. */
function objectKeys(text, i) {
  let depth = 0;
  let j = i;
  let inStr = null;
  const keys = [];
  let token = '';
  for (; j < text.length; j++) {
    const c = text[j];
    if (inStr) {
      if (c === '\\') { j++; continue; }
      if (c === inStr) inStr = null;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') { inStr = c; continue; }
    if (c === '{' || c === '(' || c === '[') { depth++; if (depth === 1) token = ''; continue; }
    if (c === '}' || c === ')' || c === ']') { depth--; if (depth === 0) break; continue; }
    if (depth === 1) {
      if (c === ':') { const k = token.trim(); if (/^[a-zA-Z]\w*$/.test(k)) keys.push(k); token = ''; }
      else if (c === ',') token = '';
      else token += c;
    }
  }
  // shorthand { n } / { n, p }
  const body = text.slice(i + 1, j);
  if (!keys.length && /^[\s\w,]+$/.test(body)) body.split(',').map((x) => x.trim()).filter(Boolean).forEach((k) => keys.push(k));
  return keys;
}

function walk(d) {
  return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
}

function check(table, srcDir) {
  const problems = [];
  for (const [key, v] of Object.entries(table)) {
    if (!v || typeof v.en !== 'string') continue;
    const a = names(v.en);
    const b = names(v.ar);
    if (a.join() !== b.join()) problems.push(`${key}: English {${a}} and Arabic {${b}} differ`);
  }
  let uses = 0;
  for (const f of walk(srcDir).filter((x) => /\.(ts|tsx)$/.test(x))) {
    const text = fs.readFileSync(f, 'utf8');
    const re = /\b(?:L\.)?t\(\s*'([a-zA-Z]\w*)'\s*(,\s*)?/g;
    let m;
    while ((m = re.exec(text))) {
      const key = m[1];
      const v = table[key];
      if (!v) continue;
      uses++;
      const need = names(v.en);
      if (!need.length) continue;
      const after = m.index + m[0].length;
      const rest = text.slice(after).trimStart();
      if (!m[2] || !rest.startsWith('{')) {
        // e.g. t('key', lang, { ... }) in i18n helpers, or called without values
        const look = text.slice(after, after + 200);
        const brace = look.indexOf('{');
        const close = look.indexOf(')');
        if (brace >= 0 && (close < 0 || brace < close)) {
          const got = objectKeys(text, after + brace);
          const miss = need.filter((n) => !got.includes(n));
          if (miss.length) problems.push(`${path.relative(srcDir, f)}: '${key}' is missing {${miss}}`);
        } else problems.push(`${path.relative(srcDir, f)}: '${key}' needs {${need}} but gets no values`);
        continue;
      }
      const got = objectKeys(text, after + (text.slice(after).length - rest.length));
      const miss = need.filter((n) => !got.includes(n));
      if (miss.length) problems.push(`${path.relative(srcDir, f)}: '${key}' is missing {${miss}}`);
    }
  }
  return { problems, uses, texts: Object.keys(table).length };
}

module.exports = { check, loadTable };

if (require.main === module) {
  const dir = process.argv[2];
  const table = loadTable(dir);
  const r = check(table, path.join(__dirname, '..', 'src'));
  r.problems.forEach((p) => console.log('FAIL  ' + p));
  console.log(`${r.texts} texts, ${r.uses} uses checked: ${r.problems.length ? r.problems.length + ' problems' : 'no unfilled {...} parts'}`);
  process.exit(r.problems.length ? 1 : 0);
}
