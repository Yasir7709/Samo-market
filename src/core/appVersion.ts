/**
 * The app's real version, read from the app's settings (app.json → expo.version), the same value the iPhone and
 * Android builds and the website are made with. Never typed by hand anywhere else (Me page, tickets).
 */
const appJson = require('../../app.json');

export const APP_VERSION: string = String(appJson?.expo?.version ?? '').trim();
