/*
 * Desktop preview window (Electron) for the Samorai web build in dist/.
 *
 * The phone app itself starts from entry.ts (Expo picks .ts before .js); Electron starts here.
 * It shows Buyer, Seller and Store phones side by side, all sharing the same demo data.
 *
 *   npm run desktop                         build the web version and open the preview window
 *   electron . --screenshot shots/now.png   draw the preview without taking focus, save a PNG, exit
 *   electron . --self-test shots/test.json  sign in as each demo account, check the screens draw, save results, exit
 */
const fs = require('fs');
const http = require('http');
const path = require('path');

if (!process.versions.electron) {
  console.log('This file is the desktop preview. Run it with: npx electron .   (the phone app starts from entry.ts)');
  process.exit(0);
}

const { app, BrowserWindow } = require('electron');

const DIST = path.join(__dirname, 'dist');
const W = 1340;
const H = 940;

function argValue(flag) {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] || '' : null;
}
const shotPath = argValue('--screenshot');
const testPath = argValue('--self-test');
const headless = shotPath !== null || testPath !== null;

const TYPES = {
  '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.ttf': 'font/ttf', '.png': 'image/png',
  '.json': 'application/json', '.ico': 'image/x-icon', '.wav': 'audio/wav',
};

function serve() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const u = decodeURIComponent((req.url || '/').split('?')[0]);
      if (u === '/__gallery') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(galleryHtml());
        return;
      }
      let f = path.join(DIST, u);
      if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(DIST, 'index.html');
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
      fs.createReadStream(f).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

// Four phones in a row, like the design pictures: sign-up role screen and home, in English and Arabic.
const GALLERY = [
  'single&w=390&lang=en&as=none',
  'single&w=390&lang=ar&as=none',
  'single&w=390&as=u_user2&lang=en',
  'single&w=390&as=u_user2&lang=ar',
];
function galleryHtml() {
  const frames = GALLERY.map((q) => '<iframe src="/?' + q + '" width="390" height="844"></iframe>').join('');
  return '<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#8C8C8C;}' +
    'body{display:flex;gap:12px;padding:7px 12px;}iframe{border:0;border-radius:18px;background:#F7F3EC;}</style></head><body>' +
    frames + '</body></html>';
}

function makeWindow(show) {
  return new BrowserWindow({
    width: W,
    height: H,
    useContentSize: true,
    show,
    focusable: !headless,
    paintWhenInitiallyHidden: true,
    backgroundColor: '#E4DDD1',
    title: 'Village Marketplace · سوق القرية — preview',
    // Headless runs draw off-screen, so the picture never depends on this Mac's display scaling.
    webPreferences: { backgroundThrottling: false, contextIsolation: true, nodeIntegration: false, offscreen: headless },
  });
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function load(win, url) {
  await win.loadURL(url);
  win.webContents.setZoomFactor(1); // ignore any zoom Electron remembered for this address
  // Let fonts load and the screens draw (well over 120 frames).
  await win.webContents.executeJavaScript('document.fonts ? document.fonts.ready.then(() => true) : true').catch(() => true);
  await wait(3500);
}

async function screenshot(win, base, file) {
  win.setContentSize(1620, 858);
  await load(win, base + '/__gallery');
  await wait(1500);
  const img = await win.webContents.capturePage();
  const out = path.resolve(process.cwd(), file || 'shots/now.png');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, img.toPNG());
  console.log('saved ' + out);
}

async function selfTest(win, base, file) {
  // Drives the real screens the way a person would open them and reads what is drawn.
  const steps = [];
  const check = async (step, query, words) => {
    let missing = words;
    for (let attempt = 0; attempt < 3 && missing.length; attempt++) {
      await load(win, base + '/?single&w=390&' + query);
      const text = await win.webContents.executeJavaScript('document.body.innerText');
      missing = words.filter((w) => !text.includes(w));
    }
    steps.push({ step, passed: missing.length === 0, detail: missing.length ? 'missing: ' + missing.join(', ') : 'shows ' + words.join(', ') });
  };
  // Marketplace first: stores are locked behind "Coming soon".
  await check('move', 'as=u_user2&lang=en', ['New near you', 'Items', 'Stores', 'Soon', 'SAR 450']);
  await check('act', 'as=u_user1&lang=en&screen=whoBought&itemId=i_sofa', ['Who bought it?', 'Someone else', "I didn't sell it, remove it"]);
  await check('hud', 'as=u_user1&lang=ar&tab=me', ['إجمالي المبيعات', 'لا يرى المستخدمون الآخرون هذا.']);
  await check('soon', 'as=u_user2&lang=ar&screen=comingSoon', ['المتاجر قريبًا', 'أخبرني عند الافتتاح']);
  const out = path.resolve(process.cwd(), file || 'shots/self-test.json');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({ version: 1, steps }, null, 2));
  console.log('saved ' + out);
}

app.whenReady().then(async () => {
  if (process.platform === 'darwin' && headless && app.dock) app.dock.hide();
  if (!fs.existsSync(path.join(DIST, 'index.html'))) {
    console.error('No web build yet: run "npm run build" first.');
    app.exit(1);
    return;
  }
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const win = makeWindow(!headless);
  try {
    if (shotPath !== null) await screenshot(win, base, shotPath);
    else if (testPath !== null) await selfTest(win, base, testPath);
    else {
      await win.loadURL(base + '/');
      return;
    }
  } catch (e) {
    console.error(e);
    app.exit(1);
    return;
  }
  server.close();
  app.exit(0);
});

app.on('window-all-closed', () => app.quit());
