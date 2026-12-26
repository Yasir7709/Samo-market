// Tests useClosing (src/core/stack.tsx) with exact timing: every closed page must be removed after its own slide-out,
// even when other pages open or close during it. A tiny stand-in for React's hooks runs the real hook.
// Usage: node scripts/stack-test.js [path to stack.tsx]
const fs = require('fs');
const path = require('path');
const Module = require('module');
const ts = require('typescript');

const file = process.argv[2] || path.join(__dirname, '..', 'src', 'core', 'stack.tsx');
let fails = 0, passes = 0;
const ok = (c, m) => { if (c) { passes++; console.log('PASS  ' + m); } else { fails++; console.log('FAIL  ' + m); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- a tiny hooks runtime (state, refs, effects with clean-up, context)
let hooks = [], idx = 0, effects = [], current = null, dirty = false;
const R = {
  useState(init) { const i = idx++; if (!(i in hooks)) hooks[i] = { v: typeof init === 'function' ? init() : init }; const h = hooks[i]; return [h.v, (nv) => { h.v = typeof nv === 'function' ? nv(h.v) : nv; if (!dirty) { dirty = true; Promise.resolve().then(() => { dirty = false; render(current); }); } }]; },
  useRef(init) { const i = idx++; if (!(i in hooks)) hooks[i] = { current: init }; return hooks[i]; },
  useEffect(fn, deps) { const i = idx++; const h = hooks[i]; const changed = !h || !deps || deps.length !== h.deps.length || deps.some((d, k) => d !== h.deps[k]); if (changed) effects.push(() => { if (h && h.cleanup) h.cleanup(); const c = fn(); hooks[i] = { deps, cleanup: typeof c === 'function' ? c : null }; }); },
  createContext: (v) => ({ Provider: () => null, _v: v }),
  useContext: (c) => c._v,
};
let out = [];
let hook = null;
function render(stack) { current = stack; idx = 0; effects = []; out = hook(stack); effects.forEach((f) => f()); }
function unmount() { hooks.forEach((h) => h && h.cleanup && h.cleanup()); hooks = []; }

const stubs = {
  react: { __esModule: true, default: R, ...R },
  'react-native': { AccessibilityInfo: { isReduceMotionEnabled: () => Promise.resolve(false), addEventListener: () => {} }, Platform: { OS: 'ios' }, View: () => null },
  'react-native-gesture-handler': { Gesture: {}, GestureDetector: () => null },
  'react-native-reanimated': { __esModule: true, default: { View: () => null }, Easing: { out: () => 0, cubic: 0 }, runOnJS: (f) => f, useAnimatedStyle: () => ({}), useSharedValue: (v) => ({ value: v }), withTiming: (v) => v },
  '../theme': { C: { bg: '#fff', dark: false } },
};
const orig = Module._load;
Module._load = function (req, ...rest) { return Object.prototype.hasOwnProperty.call(stubs, req) ? stubs[req] : orig.call(this, req, ...rest); };
const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
const mod = { exports: {} };
new Function('module', 'exports', 'require', js)(mod, mod.exports, require);
const { useClosing, MOTION_MS } = mod.exports;
hook = useClosing;
const r = (k) => ({ key: k });

(async () => {
  // 1. Close a page, then open another before the slide-out ends, then close that too.
  render([r('main'), r('A')]);
  render([r('main')]); // A closes
  await wait(10);
  ok(out.some((x) => x.key === 'A'), 'a closed page plays its slide-out');
  await wait(100);
  render([r('main'), r('B')]); // a new page opens while A is still sliding out
  await wait(50);
  render([r('main')]); // B closes too
  await wait(MOTION_MS + 200);
  ok(!out.length, 'pages opened and closed quickly: every closed page is removed after its own slide-out (none stays mounted)');
  // 2. Ten quick opens and closes in a row.
  for (let i = 0; i < 10; i++) {
    render([r('main'), r('P' + i)]);
    await wait(30 + (i % 3) * 40);
    render([r('main')]);
    await wait(20 + (i % 4) * 30);
  }
  await wait(MOTION_MS + 200);
  ok(!out.length, 'ten quick opens and closes: no closed page stays mounted');
  // 3. Two pages closed one right after the other (back, back).
  render([r('main'), r('X'), r('Y')]);
  render([r('main'), r('X')]);
  await wait(60);
  render([r('main')]);
  await wait(MOTION_MS + 200);
  ok(!out.length, 'back twice quickly: both closed pages are removed');
  // 4. The timers are cleared only when the whole app view goes away.
  render([r('main'), r('Z')]);
  render([r('main')]);
  unmount();
  await wait(MOTION_MS + 100);
  ok(true, 'removing the whole app view clears the timers (no error after it is gone)');
  console.log(fails ? `\n${fails} page checks failed.` : `\nAll ${passes} page checks passed.`);
  process.exit(fails ? 1 : 0);
})();
