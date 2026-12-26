/**
 * The short name under the app icon when the phone's language has no own translation (English).
 * iPhone: Info.plist CFBundleDisplayName. Android: res/values/strings.xml app_name.
 */
const { withInfoPlist, withStringsXml } = require('expo/config-plugins');

module.exports = function withShortName(config, { name }) {
  config = withInfoPlist(config, (c) => {
    // The same name as Android, exactly as written in app-name.json ("VillageMarket").
    c.modResults.CFBundleDisplayName = name;
    return c;
  });
  return withStringsXml(config, (c) => {
    const list = (c.modResults.resources.string = c.modResults.resources.string ?? []);
    const item = list.find((s) => s.$ && s.$.name === 'app_name');
    if (item) item._ = name;
    else list.push({ $: { name: 'app_name' }, _: name });
    return c;
  });
};
