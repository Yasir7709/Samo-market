// App Store screenshots: 6 in Arabic and 6 in English, 1320 x 2868 (iPhone 6.9"), from the sample data and the app's own
// simple pictures (no real people, phone numbers or brands). Run after "npm run build": node scripts/store-shots.js
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const dist = path.join(__dirname, '..', 'dist');
const out = path.join(__dirname, '..', 'store-screenshots');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const types = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.ttf': 'font/ttf', '.png': 'image/png', '.json': 'application/json', '.ico': 'image/x-icon', '.wav': 'audio/wav' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  let f = path.join(dist, u);
  if (!f.startsWith(dist) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(dist, 'index.html');
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
function shot(url, file) {
  return new Promise((resolve) => {
    const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'store-'));
    const p = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', `--user-data-dir=${prof}`,
      '--window-size=440,956', '--force-device-scale-factor=3', '--virtual-time-budget=9000', `--screenshot=${file}`, url], { stdio: 'ignore' });
    const t = setTimeout(() => p.kill('SIGKILL'), 60000);
    p.on('exit', () => { clearTimeout(t); resolve(); });
  });
}
const SCREENS = [
  ['1-home', 'as=u_user1'],
  ['2-post', 'as=u_user2&screen=item&itemId=i_sofa'],
  ['3-chat-offer', 'as=u_user1&screen=chat&chatId=c_sofa_u2'],
  ['4-sell', 'as=u_user1&screen=postEdit'],
  ['5-chats-hold', 'as=u_user1&tab=chats'],
  ['6-bought', 'as=u_user2&tab=me&screen=purchases&openSale=s_hp_old'],
];
server.listen(0, async () => {
  const port = server.address().port;
  fs.mkdirSync(out, { recursive: true });
  for (const lang of ['ar', 'en']) {
    for (const [name, q] of SCREENS) {
      const file = path.join(out, `${lang}-${name}.png`);
      await shot(`http://localhost:${port}/?single&w=440&data=demo&lang=${lang}&${q}`, file);
      console.log('saved', path.relative(process.cwd(), file));
    }
  }
  server.close();
});
