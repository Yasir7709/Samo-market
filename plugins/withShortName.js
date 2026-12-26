/**
 * The short name under the app icon when the phone's language has no own translation (English).
 * iPhone: Info.plist CFBundleDisplayName. Android: res/values/strings.xml app_name.
 */
const { withInfoPlist, withStringsXml } = require('expo/config-plugins');

module.exports = function withShortName(config, { name, iosName }) {
  config = withInfoPlist(config, (c) => {
    // iPhone: U+2007 between the words (a normal space is removed under the icon when the name is long).
    c.modResults.CFBundleDisplayName = iosName || name;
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
