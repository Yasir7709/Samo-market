// Pictures of the icon (as iPhone and Android show it) and the splash screen in light and dark: node scripts/brand-shots.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const root = path.join(__dirname, '..');
const out = path.join(root, 'shots', 'brand');
fs.mkdirSync(out, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'brand-'));
const url = (p) => 'file://' + path.join(root, p);
const pages = {
  icons: `<html><body style="margin:0;background:#E9EBE4;font-family:-apple-system,Arial;display:flex;gap:40px;padding:40px;align-items:flex-start">
    <div style="text-align:center"><img src="${url('assets/brand/app-icon.png')}" style="width:180px;height:180px;border-radius:40px;box-shadow:0 2px 8px #0003"><div style="margin-top:10px;font-size:15px">Village&#8199;Market</div><div style="color:#666;font-size:12px">iPhone (Apple rounds the corners)</div></div>
    <div style="text-align:center"><div style="width:180px;height:180px;border-radius:50%;overflow:hidden;box-shadow:0 2px 8px #0003"><img src="${url('assets/brand/adaptive-background.png')}" style="width:270px;height:270px;margin:-45px"></div><div style="margin-top:10px;font-size:15px">Village Market</div><div style="color:#666;font-size:12px">Android (round mask; the logo is inside the safe area)</div></div>
    <div style="text-align:center"><div style="width:96px;height:96px;background:#2E3524;border-radius:16px;display:flex;align-items:center;justify-content:center"><img src="${url('assets/brand/notification.png')}" style="width:72px;height:72px"></div><div style="color:#666;font-size:12px;margin-top:10px">Android notification icon (white on transparent)</div></div>
  </body></html>`,
  'splash-light': `<html><body style="margin:0;background:#FFFFFF;height:100vh;display:flex;align-items:center;justify-content:center"><img src="${url('assets/brand/logo.png')}" style="width:160px"></body></html>`,
  'splash-dark': `<html><body style="margin:0;background:#121410;height:100vh;display:flex;align-items:center;justify-content:center"><img src="${url('assets/brand/logo.png')}" style="width:160px"></body></html>`,
};
for (const [name, html] of Object.entries(pages)) {
  const f = path.join(tmp, name + '.html');
  fs.writeFileSync(f, html);
  const size = name === 'icons' ? '760,330' : '500,900';
  spawnSync(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--user-data-dir=${fs.mkdtempSync(path.join(os.tmpdir(), 'bp-'))}`, '--allow-file-access-from-files', `--window-size=${size}`, `--screenshot=${path.join(out, name + '.png')}`, 'file://' + f], { stdio: 'ignore', timeout: 60000 });
  console.log('saved shots/brand/' + name + '.png');
}
