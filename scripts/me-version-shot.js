// Picture of the bottom of the Me page (the version line) in English and Arabic, from the local preview build in dist/.
//   npm run build && npx electron scripts/me-version-shot.js
// Demo data on this computer only. Pictures: shots/version/.
const fs = require('fs');
const http = require('http');
const path = require('path');
const { app, BrowserWindow, session } = require('electron');

const dist = path.join(__dirname, '..', 'dist');
const out = path.join(__dirname, '..', 'shots', 'version');
fs.mkdirSync(out, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
  const server = http.createServer((req, res) => {
    let f = path.join(dist, decodeURIComponent((req.url || '/').split('?')[0]));
    if (!f.startsWith(dist) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(dist, 'index.html');
    res.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.html') ? 'text/html' : 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const ses = session.fromPartition(`version-shot-${Date.now()}`);
  ses.webRequest.onBeforeRequest({ urls: ['https://*/*', 'wss://*/*'] }, (d, cb) => cb({ cancel: true })); // nothing leaves this computer
  const win = new BrowserWindow({ width: 390, height: 844, useContentSize: true, show: false, webPreferences: { session: ses, offscreen: true } });
  const lines = {};
  for (const lang of ['en', 'ar']) {
    await win.loadURL(`${base}?single&w=390&data=demo&as=u_user2&lang=${lang}&tab=me`);
    await wait(3500);
    // Scroll every scrolling box to the end (the version line is at the bottom of Me).
    await win.webContents.executeJavaScript(`document.querySelectorAll('div').forEach((d) => { if (d.scrollHeight > d.clientHeight + 20) d.scrollTop = d.scrollHeight; }); true`);
    await wait(800);
    lines[lang] = await win.webContents.executeJavaScript(`[...document.querySelectorAll('div')].filter((d) => d.childElementCount === 0 && /^(Version|الإصدار) /.test((d.textContent || '').replace(/[\\u2066-\\u2069]/g, ''))).map((d) => d.textContent.replace(/[\\u2066-\\u2069]/g, ''))[0] || ''`);
    fs.writeFileSync(path.join(out, `me-${lang}.png`), (await win.webContents.capturePage()).toPNG());
  }
  console.log(JSON.stringify(lines));
  server.close();
  app.exit(0);
});
