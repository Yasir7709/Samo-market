// Looks for secret keys in the project files AND in every saved version in the git history (.git/objects).
// The Supabase PUBLISHABLE key (sb_publishable_...) is meant to be public and is only reported as "allowed".
// Usage: node scripts/secret-scan.js
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const root = path.join(__dirname, '..');
const RULES = [
  ['Supabase secret key', /sb_secret_[A-Za-z0-9_-]{10,}/],
  ['service_role key or JWT', /service_role["'\s:=]+[A-Za-z0-9._-]{20,}|eyJhbGciOi[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/],
  ['database connection string with password', /postgres(?:ql)?:\/\/[^:\s'"]+:[^@\s'"]{4,}@/],
  ['private key', /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
  ['AWS key', /AKIA[0-9A-Z]{16}/],
  ['Stripe live key', /sk_live_[0-9a-zA-Z]{10,}/],
  ['Google API key', /AIza[0-9A-Za-z_-]{35}/],
  ['GitHub token', /gh[pousr]_[A-Za-z0-9]{30,}/],
  ['password in code', /(?:db_?password|DB_PASS|SUPABASE_DB_PASSWORD|POSTGRES_PASSWORD)\s*[:=]\s*['"][^'"]{4,}['"]/i],
];
const ALLOWED = [/sb_publishable_[A-Za-z0-9_-]+/];

const hits = [];
const allowed = new Set();
function scanText(where, text) {
  for (const [name, re] of RULES) {
    const m = text.match(re);
    if (m) hits.push(`${name}: ${where} (${m[0].slice(0, 12)}…)`);
  }
  for (const re of ALLOWED) if (re.test(text)) allowed.add(where.split(' ')[0]);
}

// 1) Project files (not node_modules, not the git folder itself)
let files = 0;
function walk(dir) {
  for (const name of fs.readdirSync(dir)) {
    if (['node_modules', '.git', 'shots', 'ios', 'android'].includes(name)) continue;
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p);
    else if (st.size < 5 * 1024 * 1024 && !/\.(png|jpg|jpeg|ttf|wav|ico|gif|webp)$/i.test(name)) {
      files++;
      scanText(path.relative(root, p), fs.readFileSync(p, 'utf8'));
    }
  }
}
walk(root);

// 2) Every version saved in git (loose objects; packed history is checked too if present)
let objects = 0;
const objDir = path.join(root, '.git', 'objects');
if (fs.existsSync(objDir)) {
  for (const sub of fs.readdirSync(objDir)) {
    if (!/^[0-9a-f]{2}$/.test(sub)) continue;
    for (const f of fs.readdirSync(path.join(objDir, sub))) {
      try {
        const raw = zlib.inflateSync(fs.readFileSync(path.join(objDir, sub, f)));
        objects++;
        scanText(`git object ${sub}${f}`, raw.toString('utf8'));
      } catch {
        // not an object
      }
    }
  }
  const packDir = path.join(objDir, 'pack');
  const packs = fs.existsSync(packDir) ? fs.readdirSync(packDir).filter((x) => x.endsWith('.pack')) : [];
  for (const pk of packs) {
    // Packed objects are compressed one by one: inflate every zlib stream found in the file.
    const buf = fs.readFileSync(path.join(packDir, pk));
    for (let i = 12; i < buf.length - 2; i++) {
      if (buf[i] === 0x78 && (buf[i + 1] === 0x9c || buf[i + 1] === 0x01 || buf[i + 1] === 0xda)) {
        try {
          const out = zlib.inflateSync(buf.subarray(i), { finishFlush: zlib.constants.Z_SYNC_FLUSH });
          objects++;
          scanText(`git pack ${pk}@${i}`, out.toString('utf8'));
        } catch {
          // not a stream start
        }
      }
    }
  }
}

console.log(`Checked ${files} project files and ${objects} saved versions in the git history.`);
if (allowed.size) console.log(`Allowed (meant to be public): the Supabase publishable key, in ${[...allowed].filter((x) => !x.startsWith('git')).join(', ') || 'git history'}.`);
if (hits.length) {
  console.log(`FOUND ${hits.length} possible secrets:`);
  [...new Set(hits)].forEach((h) => console.log('  ' + h));
  process.exit(1);
}
console.log('No secret keys found (no secret key, service_role key, database password or private key).');
