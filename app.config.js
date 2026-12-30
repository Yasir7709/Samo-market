/**
 * Adds the short name under the app icon (from app-name.json) to app.json.
 * iPhone: CFBundleDisplayName per language. Android: app_name per language (no iPhone-only keys in Android text files).
 * The project name stays "Village Marketplace", so the bundle id, package, URL scheme, slug, app data and the
 * .ipa / .apk names do not change.
 *
 * The name is used exactly as written, the same on iPhone and Android ("VillageMarket": one word, so the iPhone shows it
 * in full under the icon). Change it only in app-name.json.
 */
const short = require('./app-name.json');
const en = require('./locales/en.json');
const ar = require('./locales/ar.json');

const withName = (file, name) => ({ ...file, ios: { ...file.ios, CFBundleDisplayName: name }, android: { ...file.android, app_name: name } });

/**
 * The public website build only (VM_WEB=public, set by scripts/build-site.js): the web files are made for the website's
 * sub-folder (Expo base URL), read from WEB_APP_URL in src/config/server.ts (the one place for the address).
 * The iPhone and Android builds and the local preview never set VM_WEB, so nothing changes for them.
 */
function webBaseUrl() {
  if (process.env.VM_WEB !== 'public') return null;
  const src = require('fs').readFileSync(require('path').join(__dirname, 'src/config/server.ts'), 'utf8');
  const m = src.match(/export const WEB_APP_URL = '([^']+)'/);
  if (!m) throw new Error('WEB_APP_URL is missing in src/config/server.ts');
  return new URL(m[1]).pathname.replace(/\/+$/, '');
}

module.exports = ({ config }) => {
  const base = webBaseUrl();
  return {
    ...config,
    ...(base ? { experiments: { ...(config.experiments ?? {}), baseUrl: base } } : null),
    locales: { en: withName(en, short.en), ar: withName(ar, short.ar) },
    plugins: [...(config.plugins ?? []), ['./plugins/withShortName', { name: short.en }]],
  };
};
