// Builds the PUBLIC website version of the app into dist-site/ (for https://…/village-marketplace/app/).
//   node scripts/build-site.js [outDir]
// - The address comes from WEB_APP_URL in src/config/server.ts (the one place). Its folder becomes Expo's base URL,
//   so every file, font, picture and icon loads from the sub-folder.
// - EXPO_PUBLIC_VM_WEB=public: the app knows it is the public website (real server only, no demo, no three-phone preview).
// - EXPO_PUBLIC_VM_BUILD + version.json: a new publish is noticed and loaded (no old version stays on screen).
// - manifest.webmanifest gets the sub-folder as its start address.
// No keys or tokens are used. Nothing is sent anywhere.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const out = path.resolve(root, process.argv[2] || 'dist-site');
const cfg = fs.readFileSync(path.join(root, 'src/config/server.ts'), 'utf8');
const url = (cfg.match(/export const WEB_APP_URL = '([^']+)'/) || [])[1];
if (!url || !/^https:\/\/[^/]+\/(.+\/)?$/.test(url)) throw new Error('WEB_APP_URL in src/config/server.ts must be an https address ending with "/"');
const base = new URL(url).pathname.replace(/\/+$/, ''); // "/village-marketplace/app"
const build = process.env.VM_BUILD_ID || `${new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14)}`;

console.log(`Website build ${build} for ${url} (folder ${base || '/'}) → ${path.relative(root, out) || '.'}`);
const env = { ...process.env, CI: '1', EXPO_OFFLINE: '1', VM_WEB: 'public', EXPO_PUBLIC_VM_WEB: 'public', EXPO_PUBLIC_VM_BUILD: build };
const r = spawnSync('npx', ['expo', 'export', '--platform', 'web', '--output-dir', out, '--clear'], { cwd: root, env, stdio: 'inherit' });
if (r.status !== 0) process.exit(r.status || 1);

// The start address of the installed app = the sub-folder.
const mf = path.join(out, 'manifest.webmanifest');
const m = JSON.parse(fs.readFileSync(mf, 'utf8'));
Object.assign(m, { id: `${base}/`, start_url: `${base}/`, scope: `${base}/` });
fs.writeFileSync(mf, JSON.stringify(m, null, 2) + '\n');
// Which build is the newest (read by the app with no cache).
fs.writeFileSync(path.join(out, 'version.json'), JSON.stringify({ build, url }) + '\n');
// Every file the page loads must be inside the sub-folder.
const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
const abs = [...html.matchAll(/(?:src|href)="(\/[^"]*)"/g)].map((x) => x[1]).filter((p) => !p.startsWith(base + '/'));
if (abs.length) {
  console.error('error: files outside the website folder: ' + abs.join(', '));
  process.exit(1);
}
const js = fs.readdirSync(path.join(out, '_expo/static/js/web')).filter((f) => f.endsWith('.js'));
const bundle = js.map((f) => fs.readFileSync(path.join(out, '_expo/static/js/web', f), 'utf8')).join('\n');
if (!bundle.includes(`${base}/assets/`)) {
  console.error(`error: the fonts and pictures do not load from ${base}/assets/`);
  process.exit(1);
}
console.log(`Done: ${js.length} app files, fonts and pictures from ${base}/assets/, version ${build}.`);
