/**
 * Adds the short name under the app icon (from app-name.json) to app.json.
 * iPhone: CFBundleDisplayName per language. Android: app_name per language (no iPhone-only keys in Android text files).
 * The project name stays "Village Marketplace", so the bundle id, package, app data and the .ipa / .apk names do not change.
 *
 * The iPhone removes normal spaces from names longer than about 12 characters ("VillageMarket"), so on the iPhone the
 * spaces become U+2007 (figure space), which it keeps. Android keeps the normal space. Change the name only in app-name.json.
 */
const short = require('./app-name.json');
const en = require('./locales/en.json');
const ar = require('./locales/ar.json');

/** The iPhone name: normal spaces → U+2007 (kept by the iPhone under the icon). */
const iosName = (name) => String(name).replace(/ /g, ' ');
const withName = (file, name, ios) => ({ ...file, ios: { ...file.ios, CFBundleDisplayName: ios }, android: { ...file.android, app_name: name } });

module.exports = ({ config }) => ({
  ...config,
  locales: { en: withName(en, short.en, iosName(short.en)), ar: withName(ar, short.ar, short.ar) },
  plugins: [...(config.plugins ?? []), ['./plugins/withShortName', { name: short.en, iosName: iosName(short.en) }]],
});
