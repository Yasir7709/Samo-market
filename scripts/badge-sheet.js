// One picture with close-ups of the red number (1, 9, 12, 120) on the bell and on Chats: English and Arabic, Light and
// Dark, normal and large text. Uses the web build (dist/) with headless Chrome at 2x. Usage: node scripts/badge-sheet.js <out.png>
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const dist = path.join(__dirname, '..', 'dist');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const types = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.ttf': 'font/ttf', '.png': 'image/png', '.json': 'application/json', '.ico': 'image/x-icon', '.wav': 'audio/wav' };
const out = path.resolve(process.argv[2] || 'shots/badge-sheet.png');

const rows = [];
for (const [lang, theme, scale] of [['en', 'light', 1], ['ar', 'light', 1], ['en', 'dark', 1], ['ar', 'dark', 1], ['en', 'light', 1.35], ['ar', 'dark', 1.35]]) {
  rows.push({ label: `${lang === 'en' ? 'English' : 'Arabic'} · ${theme === 'dark' ? 'Dark' : 'Light'}${scale > 1 ? ' · large text' : ''}`, cells: [1, 9, 12, 120].map((n) => `/?single&w=390&data=demo&as=u_user1&lang=${lang}&theme=${theme}&badgeN=${n}${scale > 1 ? '&textScale=' + scale : ''}`) });
}
// Each cell: the bell (top right; top left in Arabic) and the bottom bar of the same screen.
const cell = (u, lang) => `<div class="c"><div class="bell" style="${lang === 'ar' ? 'left:0' : 'right:0'}"><iframe src="${u}" style="top:-70px;${lang === 'ar' ? 'left:-4px' : 'right:-4px'}"></iframe></div><div class="bar"><iframe src="${u}" style="top:-776px;left:0"></iframe></div></div>`;
const sheet = `<!doctype html><meta charset="utf-8"><style>
body{margin:0;padding:12px;background:#d9d9de;font:600 13px -apple-system,Helvetica,Arial;color:#222}
.r{display:flex;gap:10px;margin-bottom:10px;align-items:flex-start}.l{width:96px;padding-top:30px}
.c{position:relative;width:390px;height:150px;border-radius:10px;overflow:hidden;background:#888}
.bell{position:absolute;top:0;width:110px;height:72px;overflow:hidden;border-radius:0 0 10px 10px}
.bar{position:absolute;bottom:0;left:0;width:390px;height:68px;overflow:hidden}
iframe{position:absolute;width:390px;height:844px;border:0}
.h{display:flex;gap:10px;margin:0 0 6px 106px}.h div{width:390px;text-align:center}
</style><div class="h"><div>1</div><div>9</div><div>12</div><div>120 → 99+</div></div>
${rows.map((r) => `<div class="r"><div class="l">${r.label}</div>${r.cells.map((u) => cell(u, /lang=ar/.test(u) ? 'ar' : 'en')).join('')}</div>`).join('\n')}`;

const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  if (u === '/__sheet.html') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(sheet); return; }
  let f = path.join(dist, u);
  if (!f.startsWith(dist) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(dist, 'index.html');
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
server.listen(0, () => {
  const port = server.address().port;
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'sheet-'));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const w = 12 * 2 + 106 + 4 * 400, h = 40 + rows.length * 160;
  const p = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', `--user-data-dir=${prof}`, '--force-device-scale-factor=2',
    `--window-size=${w},${h}`, '--virtual-time-budget=30000', `--screenshot=${out}`, `http://127.0.0.1:${port}/__sheet.html`], { stdio: 'ignore' });
  const t = setTimeout(() => p.kill('SIGKILL'), 180000);
  p.on('exit', () => { clearTimeout(t); server.close(); console.log(fs.existsSync(out) ? 'saved ' + out : 'FAILED'); process.exit(0); });
});
