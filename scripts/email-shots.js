// Pictures of the email templates (as a mail app would show them), light and dark: node scripts/email-shots.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const root = path.join(__dirname, '..');
const out = path.join(root, 'shots', 'emails');
fs.mkdirSync(out, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mail-'));
// Fill the template like Supabase does: a sample code; language: saved Arabic, saved English, and unknown (both).
const fill = (html, lang) => {
  // Picture only: the logo from web/site (the live address works once the website is published).
  let h = html.replace('https://yasir7709.github.io/village-marketplace/logo.png', 'file://' + path.join(root, 'web', 'site', 'logo.png')).replace(/\{\{ \.Token \}\}/g, '482913').replace(/\{\{ \.NewEmail \}\}/g, 'sara@example.com').replace(/\{\{ \.OldEmail \}\}/g, 'sara.old@example.com').replace(/\{\{ \.Email \}\}/g, 'sara@example.com');
  const m = h.match(/\{\{ if \.Data\.lang \}\}\{\{ if eq \.Data\.lang "en" \}\}([\s\S]*?)\{\{ else \}\}([\s\S]*?)\{\{ end \}\}\{\{ else \}\}([\s\S]*?)\{\{ end \}\}/);
  if (!m) return h;
  return h.replace(m[0], lang === 'en' ? m[1] : lang === 'ar' ? m[2] : m[3]);
};
for (const [name, lang, dark] of [['confirm-signup', 'ar', false], ['confirm-signup', 'en', true], ['reset-password', 'both', false], ['change-email', 'en', false], ['password-changed', 'both', false], ['password-changed', 'both', true], ['email-changed', 'both', false], ['email-changed', 'both', true]]) {
  const html = fill(fs.readFileSync(path.join(root, 'supabase', 'emails', name + '.html'), 'utf8'), lang);
  const file = path.join(tmp, `${name}-${lang}.html`);
  fs.writeFileSync(file, html);
  const png = path.join(out, `${name}-${lang}${dark ? '-dark' : ''}.png`);
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'mailp-'));
  spawnSync(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--user-data-dir=${prof}`, '--allow-file-access-from-files', '--window-size=560,820', ...(dark ? ['--blink-settings=preferredColorScheme=0'] : []), `--screenshot=${png}`, 'file://' + file], { stdio: 'ignore', timeout: 60000 });
  console.log('saved', path.relative(root, png));
}
