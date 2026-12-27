// Takes screenshots of the web build (dist/) with headless Chrome, then exits.
// Usage: node scripts/shoot.js <outDir> <name>=<query>[@WIDTHxHEIGHT] ...
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const dist = path.join(__dirname, '..', 'dist');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const types = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.ttf': 'font/ttf', '.png': 'image/png', '.json': 'application/json', '.ico': 'image/x-icon', '.wav': 'audio/wav' };

const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  let f = path.join(dist, u);
  if (!f.startsWith(dist) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(dist, 'index.html');
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

function shot(url, file, w, h) {
  return new Promise((resolve) => {
    const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'shoot-'));
    const p = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', `--user-data-dir=${prof}`,
      `--window-size=${w},${h}`, `--virtual-time-budget=${process.env.SHOOT_BUDGET || 9000}`, `--screenshot=${file}`, url], { stdio: 'ignore' });
    const t = setTimeout(() => p.kill('SIGKILL'), 60000);
    p.on('exit', () => { clearTimeout(t); resolve(); });
  });
}

server.listen(0, async () => {
  const port = server.address().port;
  const out = process.argv[2];
  fs.mkdirSync(out, { recursive: true });
  for (const arg of process.argv.slice(3)) {
    const [name, rest] = arg.split(/=(.*)/s);
    const [query, size] = rest.split('@');
    const [w, h] = (size || '390x844').split('x').map(Number);
    const file = path.join(out, `${name}.png`);
    await shot(`http://127.0.0.1:${port}/?${query}`, file, w, h);
    console.log(fs.existsSync(file) ? `saved ${file}` : `FAILED ${name}`);
  }
  server.close();
  process.exit(0);
});
