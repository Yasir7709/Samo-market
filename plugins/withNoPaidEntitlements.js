/**
 * Removes every iOS entitlement that needs a paid Apple developer account, so the unsigned
 * .ipa can be installed with SideStore on a free account:
 * push (aps-environment), Apple Pay, Sign in with Apple, associated domains, app groups, iCloud.
 * Also drops the "remote-notification" background mode. Local notifications still work.
 */
const { withEntitlementsPlist, withInfoPlist } = require('expo/config-plugins');

const PAID_KEYS = [
  'aps-environment',
  'com.apple.developer.in-app-payments',
  'com.apple.developer.applesignin',
  'com.apple.developer.associated-domains',
  'com.apple.security.application-groups',
  'com.apple.developer.icloud-container-identifiers',
  'com.apple.developer.icloud-services',
  'com.apple.developer.ubiquity-container-identifiers',
  'com.apple.developer.ubiquity-kvstore-identifier',
  'com.apple.developer.icloud-container-environment',
];

// The TestFlight / App Store build sets KEEP_PAID_ENTITLEMENTS=1: push (production) and Sign in with Apple are kept.
// The SideStore build (free account) does not: everything that needs a paid account is removed.
const KEEP = process.env.KEEP_PAID_ENTITLEMENTS === '1';
module.exports = function withNoPaidEntitlements(config) {
  config = withEntitlementsPlist(config, (c) => {
    for (const k of PAID_KEYS) delete c.modResults[k];
    if (KEEP) {
      c.modResults['aps-environment'] = 'production';
      c.modResults['com.apple.developer.applesignin'] = ['Default'];
    }
    return c;
  });
  config = withInfoPlist(config, (c) => {
    if (KEEP) return c;
    const modes = c.modResults.UIBackgroundModes;
    if (Array.isArray(modes)) {
      const left = modes.filter((m) => m !== 'remote-notification');
      if (left.length) c.modResults.UIBackgroundModes = left;
      else delete c.modResults.UIBackgroundModes;
    }
    return c;
  });
  return config;
};
