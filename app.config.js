/**
 * Adds the short name under the app icon (from app-name.json) to app.json.
 * iPhone: CFBundleDisplayName per language. Android: app_name per language (no iPhone-only keys in Android text files).
 * The project name stays "Village Marketplace", so the bundle id, package, app data and the .ipa / .apk names do not change.
 */
const short = require('./app-name.json');
const en = require('./locales/en.json');
const ar = require('./locales/ar.json');

const withName = (file, name) => ({ ...file, ios: { ...file.ios, CFBundleDisplayName: name }, android: { ...file.android, app_name: name } });

module.exports = ({ config }) => ({
  ...config,
  locales: { en: withName(en, short.en), ar: withName(ar, short.ar) },
  plugins: [...(config.plugins ?? []), ['./plugins/withShortName', { name: short.en }]],
});
