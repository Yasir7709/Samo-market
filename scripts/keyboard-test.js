// Keyboard bug test: a tap inside a text box must never close the keyboard (iPhone).
// Runs the REAL closeOnTap (src/ui/keyboard.tsx) and the real text box (src/ui/TextBox.tsx) in a small copy of
// React Native's touch rules (the responder system): the deepest view is asked first, but when a view is still the
// touch owner from the tap before, React Native skips it and asks only its parents. onTouchStart then goes from the
// touched view up to the page. The same touches run on the OLD code (scripts/fixtures/keyboard-old.tsx.txt), which
// must fail, and on the new code, which must pass.
// Usage: node scripts/keyboard-test.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
const ts = require('typescript');

const root = path.join(__dirname, '..');
let fails = 0, passes = 0;
const ok = (c, m) => { if (c) { passes++; console.log('PASS  ' + m); } else { fails++; console.log('FAIL  ' + m); } };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kbtest-'));
const compile = (src, out) => {
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true, jsx: ts.JsxEmit.React } }).outputText;
  fs.writeFileSync(path.join(tmp, out), js);
  return path.join(tmp, out);
};
const file = (p) => fs.readFileSync(path.join(root, p), 'utf8');

// ---------- stand-ins for the phone
const S = { dismiss: 0, visible: false, focused: null, listeners: {} };
const RN = {
  Platform: { OS: 'ios', select: (o) => o.ios ?? o.default },
  Keyboard: {
    dismiss: () => { S.dismiss++; S.visible = false; (S.listeners.keyboardWillHide || []).forEach((f) => f({})); },
    isVisible: () => S.visible,
    addListener: (ev, f) => { (S.listeners[ev] = S.listeners[ev] || []).push(f); return { remove() {} }; },
  },
  TextInput: Object.assign(function TextInput() { return null; }, { State: { currentlyFocusedInput: () => S.focused } }),
  Pressable: 'Pressable', Text: 'Text', View: 'View',
};
const stubs = { 'react-native': RN, '../theme': { C: {}, F: {} }, react: require('react'), '../core/site': { previewQuery: () => new URLSearchParams('') } };
const orig = Module._load;
Module._load = function (req, ...rest) { return Object.prototype.hasOwnProperty.call(stubs, req) ? stubs[req] : orig.call(this, req, ...rest); };


function load(kbSource, tag) {
  for (const k of Object.keys(S.listeners)) delete S.listeners[k];
  const kb = require(compile(kbSource, `keyboard-${tag}.js`));
  const quiet = console.error; console.error = () => {};
  try { kb.useKeyboard(); } catch { /* the hook itself needs a page; its keyboard listeners are now on */ }
  console.error = quiet;
  return kb;
}
const showKeyboard = () => { S.visible = true; (S.listeners.keyboardWillShow || []).forEach((f) => f({ endCoordinates: { screenY: 500, height: 336 } })); };

// ---------- a small page: page (closeOnTap) > form > [box A, box B], empty area, Send button
function page(kb, boxTouchStart) {
  const n = (name, rect, props = {}, kids = []) => {
    const node = { name, rect, props, kids, parent: null, host: { name, measureInWindow: (cb) => setTimeout(() => cb(rect.x, rect.y, rect.w, rect.h), 1) } };
    kids.forEach((k) => { k.parent = node; });
    return node;
  };
  const boxProps = (name) => ({ onStartShouldSetResponder: () => true, onTouchStart: boxTouchStart, onPress: () => { S.focused = nodes[name].host; } });
  const nodes = {};
  nodes.A = n('box A', { x: 16, y: 700, w: 300, h: 44 }, boxProps('A'));
  nodes.B = n('box B', { x: 16, y: 620, w: 300, h: 44 }, boxProps('B'));
  nodes.form = n('form', { x: 0, y: 600, w: 390, h: 160 }, {}, [nodes.A, nodes.B]);
  nodes.handle = n('selection handle area', { x: 0, y: 690, w: 390, h: 70 }, {}); // next to box A, outside it
  nodes.empty = n('empty area', { x: 0, y: 100, w: 390, h: 400 }, {});
  nodes.send = n('Send', { x: 330, y: 700, w: 44, h: 44 }, { onStartShouldSetResponder: () => true, onPress: () => { S.sent++; } });
  nodes.page = n('page', { x: 0, y: 0, w: 390, h: 844 }, { ...kb.closeOnTap }, [nodes.form, nodes.handle, nodes.empty, nodes.send]);
  return nodes;
}
const chain = (node) => { const out = []; for (let x = node; x; x = x.parent) out.push(x); return out; }; // deepest first
const lca = (a, b) => { const up = new Set(chain(a)); return chain(b).find((x) => up.has(x)); };
let ts0 = 1000;
let responder = null;
/** One touch, by React Native's rules. keep: the touch owner is not released afterwards (the bug's situation). */
async function touch(nodes, target, { x, y, keep = false } = {}) {
  ts0 += 137;
  const nativeEvent = { timestamp: ts0, identifier: 1, pageX: x ?? target.rect.x + 10, pageY: y ?? target.rect.y + 10, target: target.host };
  const ev = { nativeEvent, target: target.host };
  // 1. Who takes the touch: from the touched view up, or (when a view still owns the touch) from the common parent,
  //    skipping the owner itself.
  const from = responder ? lca(responder, target) : target;
  let list = chain(from);
  if (from === responder) list = list.slice(1);
  let granted = null;
  for (const v of list) {
    const f = v.props.onStartShouldSetResponder;
    if (f && f(ev)) { granted = v; break; }
  }
  if (granted) responder = granted;
  // 2. onTouchStart: from the touched view up to the page.
  for (const v of chain(target)) v.props.onTouchStart?.(ev);
  await new Promise((r) => setTimeout(r, 30)); // measurements and decisions
  // 3. Release: the owner's press runs (a button press, or focusing a box).
  if (granted && granted === target) granted.props.onPress?.(ev);
  if (target === nodes.A || target === nodes.B) S.focused = target.host; // iPhone moves the cursor / focus itself
  if (!keep) responder = null;
}

async function scenario(kb, boxTouchStart) {
  Object.assign(S, { dismiss: 0, visible: false, focused: null, sent: 0 });
  responder = null;
  const nodes = page(kb, boxTouchStart);
  const r = {};
  // 1. First tap in box A: it opens the keyboard, and box A stays the touch owner.
  await touch(nodes, nodes.A, { keep: true });
  showKeyboard();
  r.first = S.dismiss === 0 && S.visible && S.focused === nodes.A.host;
  // 2. Second tap in the same box while it is still the touch owner (move the cursor).
  await touch(nodes, nodes.A, { x: 120, y: 720, keep: true });
  r.second = S.dismiss === 0 && S.visible;
  // 3. Double tap (select a word), still the owner.
  await touch(nodes, nodes.A, { x: 200, y: 715, keep: true });
  await touch(nodes, nodes.A, { x: 201, y: 715, keep: true });
  r.double = S.dismiss === 0 && S.visible;
  // 3b. Triple tap and a long press / dragging the cursor (the touch starts in the box).
  for (let i = 0; i < 3; i++) await touch(nodes, nodes.A, { x: 60, y: 712, keep: true });
  r.triple = S.dismiss === 0 && S.visible;
  // 3c. Dragging a selection handle just outside box A (within 12 px): the touched view is not the box.
  await touch(nodes, nodes.handle, { x: 160, y: 750, keep: true });
  r.handle = S.dismiss === 0 && S.visible;
  // 4. Tap in another box (B) while A still owns the touch: focus moves to B and the keyboard stays.
  await touch(nodes, nodes.B, { keep: false });
  r.other = S.dismiss === 0 && S.visible && S.focused === nodes.B.host;
  // 5. Tap on an empty area: the keyboard closes (once).
  await touch(nodes, nodes.empty);
  r.empty = S.dismiss === 1 && !S.visible;
  // 6. Tap on a button with the keyboard open: it works on the first tap and does not close the keyboard.
  S.focused = nodes.B.host;
  showKeyboard();
  await touch(nodes, nodes.send);
  r.button = S.sent === 1 && S.dismiss === 1 && S.visible;
  return r;
}

(async () => {
  // ---------- the OLD code must fail
  const oldKb = load(file('scripts/fixtures/keyboard-old.tsx.txt'), 'old');
  const oldR = await scenario(oldKb, () => {});
  ok(!oldR.second || !oldR.double || !oldR.other, `the OLD code fails the test (second tap ${oldR.second ? 'ok' : 'CLOSED the keyboard'}, double tap ${oldR.double ? 'ok' : 'CLOSED it'}, other box ${oldR.other ? 'ok' : 'CLOSED it'})`);

  // ---------- the NEW code must pass
  const newKb = load(file('src/ui/keyboard.tsx'), 'new');
  stubs['./keyboard'] = newKb;
  const box = require(compile(file('src/ui/TextBox.tsx'), 'TextBox.js'));
  const seen = [];
  const el = box.TextInput.render({ value: 'hi', onTouchStart: (e) => seen.push(e) }, null); // the real text box
  ok(el && el.type === RN.TextInput && typeof el.props.onTouchStart === 'function' && el.props.value === 'hi', 'the app\'s text box is React Native\'s TextInput with all its props, plus its own onTouchStart');
  const r = await scenario(newKb, el.props.onTouchStart);
  ok(r.first, 'new: first tap in the box opens the keyboard');
  ok(r.second, 'new: second tap in the same box while it is still the touch owner → the keyboard stays (cursor moves, no jump)');
  ok(r.double, 'new: double tap (select a word) → the keyboard stays, so the Select / Select All menu stays');
  ok(r.triple, 'new: triple tap and long press (the touch starts in the box) → the keyboard stays');
  ok(r.handle, 'new: dragging a selection handle just outside the box (within 12 px of the focused box) → the keyboard stays');
  ok(r.other, 'new: tap in another box → focus moves straight to it and the keyboard stays open');
  ok(r.empty, 'new: tap on an empty area → the keyboard closes (once)');
  ok(r.button, 'new: tap on a button (Send) → it works with the first tap and the keyboard stays');
  ok(seen.length > 0, 'the text box still passes its touches to a page\'s own onTouchStart');

  // onStartShouldSetResponder only decides.
  Object.assign(S, { dismiss: 0, visible: true, focused: null });
  showKeyboard();
  const said = newKb.closeOnTap.onStartShouldSetResponder({ nativeEvent: { timestamp: 9e9, identifier: 1, pageX: 5, pageY: 5 }, target: {} });
  ok(said === false && S.dismiss === 0, 'onStartShouldSetResponder never closes the keyboard by itself; it returns false');
  newKb.closeOnTap.onTouchStart({ nativeEvent: { timestamp: 9e9, identifier: 1, pageX: 5, pageY: 5 }, target: {} });
  await new Promise((res) => setTimeout(res, 30));
  ok(S.dismiss === 1, '…and the decision comes in onTouchStart, after the text box has marked its touch');
  // A long chat message scrolling inside the box: the touch starts in the box, so the keyboard stays.
  Object.assign(S, { dismiss: 0 });
  showKeyboard();
  const nodes = page(newKb, el.props.onTouchStart);
  S.focused = nodes.A.host;
  responder = nodes.A;
  for (let i = 0; i < 4; i++) await touch(nodes, nodes.A, { x: 100, y: 705 + i * 8, keep: true });
  ok(S.dismiss === 0 && S.visible, 'new: scrolling a long message inside the chat box does not close the keyboard');

  // ---------- the whole app uses it
  const src = [];
  const walk = (d) => { for (const f of fs.readdirSync(path.join(root, d))) { const p = path.join(d, f); if (fs.statSync(path.join(root, p)).isDirectory()) walk(p); else if (/\.tsx?$/.test(f)) src.push(p); } };
  walk('src');
  const direct = src.filter((p) => !/src[\\/]ui[\\/](TextBox|keyboard)\.tsx$/.test(p)).filter((p) => { const m = file(p).match(/import\s*\{([^}]*)\}\s*from\s*'react-native'/); return m && m[1].split(',').map((x) => x.trim()).includes('TextInput'); });
  const users = src.filter((p) => /<TextInput\b/.test(file(p)));
  const marked = users.filter((p) => /import \{ TextInput \} from '\.{1,2}\/(ui\/)?TextBox';/.test(file(p)) || /TextBox\.tsx$/.test(p));
  ok(direct.length === 0, `no page uses React Native's TextInput directly${direct.length ? ': ' + direct.join(', ') : ''}`);
  ok(users.length >= 12 && marked.length === users.length, `every text box marks its touches (${marked.length} of ${users.length} files: chat, offer and counter offer, new post, search, price filters, profile, login, sign-up, codes, tickets, ratings, reports, Admin all use the shared boxes)`);
  const kit = file('src/ui/kit.tsx'), chat = file('src/screens/chat.tsx');
  ok(/backgroundColor: bg, paddingTop: top \? insets\.top : 0 \}\} \{\.\.\.closeOnTap\}/.test(kit) && /zIndex: 50, paddingBottom: kb\.pad \}\} \{\.\.\.closeOnTap\}/.test(kit) && /\{\.\.\.closeOnTap\}/.test(chat),
    'Screen, Sheet and the chat page use the shared closeOnTap');
  ok(/keyboardDismissMode="on-drag"/.test(kit) && /onPress=\{\(\) => Keyboard\.dismiss\(\)\}/.test(file('src/ui/keyboard.tsx')), 'scrolling and "Done" still close the keyboard');
  const kbSrc = file('src/ui/keyboard.tsx');
  ok(/const SLOP = 12;/.test(kbSrc) && !/onStartShouldSetResponder: \(\) => \{\s*if \(ks\.shown\) Keyboard\.dismiss\(\)/.test(kbSrc), 'the old "close on touch start" is gone; 12 px around the focused box count as inside');

  // ---------- privacy manifest
  const app = JSON.parse(file('app.json')).expo;
  const types = app.ios.privacyManifests.NSPrivacyCollectedDataTypes;
  for (const t of ['NSPrivacyCollectedDataTypeSearchHistory', 'NSPrivacyCollectedDataTypeCoarseLocation']) {
    const e = types.filter((x) => x.NSPrivacyCollectedDataType === t);
    ok(e.length === 1 && e[0].NSPrivacyCollectedDataTypeLinked === true && e[0].NSPrivacyCollectedDataTypeTracking === false
      && JSON.stringify(e[0].NSPrivacyCollectedDataTypePurposes) === '["NSPrivacyCollectedDataTypePurposeAppFunctionality"]', `privacy manifest: ${t.replace('NSPrivacyCollectedDataType', '')}, linked, no tracking, App Functionality only`);
  }
  ok(types.length === 13 && new Set(types.map((x) => x.NSPrivacyCollectedDataType)).size === 13, 'privacy manifest: the 11 earlier types are still there, 13 in all, none twice');
  const and = app.android;
  ok(!/NSLocation|expo-location/.test(file('app.json') + file('app.config.js')) && !(and.permissions || []).some((x) => /LOCATION/.test(x))
    && ['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION'].every((x) => and.blockedPermissions.includes('android.permission.' + x)) && !JSON.parse(file('package.json')).dependencies['expo-location'],
    'no location permission (none on iPhone, still blocked on Android) and no GPS package: the area is chosen by the person');
  ok(app.version === '1.0.1', 'the version is 1.0.1 (the privacy text changed for the website)');

  console.log(fails ? `\n${fails} keyboard checks failed.` : `\nAll ${passes} keyboard checks passed.`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
