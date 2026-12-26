// Tests the TestFlight upload step on this computer with a stand-in for Apple's upload tool (nothing is uploaded,
// no keys are used): a failed upload must fail the step, and "Uploaded" is printed only after a real success.
// Usage: node scripts/workflow-test.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const YAML = require('yaml');

const root = path.join(__dirname, '..');
let fails = 0, passes = 0;
const ok = (c, m) => { if (c) { passes++; console.log('PASS  ' + m); } else { fails++; console.log('FAIL  ' + m); } };

const wf = YAML.parse(fs.readFileSync(path.join(root, '.github', 'workflows', 'testflight.yml'), 'utf8'));
YAML.parse(fs.readFileSync(path.join(root, '.github', 'workflows', 'build.yml'), 'utf8'));
ok(true, 'both workflow files are valid YAML');
const macs = wf.on.workflow_dispatch.inputs.mac.options;
ok(!macs.includes('macos-14') && macs.includes('macos-15') && macs.includes('macos-26'), 'TestFlight: macos-14 (no Xcode 26) is no longer in the list of Macs');
const steps = Object.values(wf.jobs).flatMap((j) => j.steps ?? []);
const upload = steps.find((s) => /Upload to App Store Connect/.test(s.name ?? ''));
ok(!!upload && /set -o pipefail/.test(upload.run), 'TestFlight: the upload step has set -o pipefail');

// Run the step the way GitHub does (bash -e), with a stand-in "xcrun altool" that answers as given.
function runStep(altoolOutput, altoolExit) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wf-'));
  const bin = path.join(tmp, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'xcrun'), `#!/bin/bash\ncat <<'OUT'\n${altoolOutput}\nOUT\nexit ${altoolExit}\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(tmp, 'key.p8'), 'stand-in');
  const r = spawnSync('bash', ['-e', '-c', upload.run], {
    encoding: 'utf8',
    env: { PATH: `${bin}:/usr/bin:/bin`, HOME: tmp, RUNNER_TEMP: tmp, ASC_KEY_PATH: path.join(tmp, 'key.p8'), ASC_KEY_ID: 'KEY', ASC_ISSUER_ID: 'ISSUER', IPA: path.join(tmp, 'app.ipa'), BUILD_NUMBER: '42' },
  });
  return { code: r.status, out: (r.stdout ?? '') + (r.stderr ?? '') };
}
const cases = [
  ['altool fails (exit 1)', 'Running altool...\n*** Error: Unable to authenticate. (-19209)', 1, false],
  ['altool says ERROR ITMS but ends with 0', 'Running altool...\nERROR ITMS-90189: "Redundant Binary Upload. You\'ve already uploaded a build with build number 42."', 0, false],
  ['altool says UPLOAD FAILED but ends with 0', 'UPLOAD FAILED with 1 error', 0, false],
  ['altool says "*** Error" but ends with 0', '*** Error: Error uploading \'app.ipa\'.', 0, false],
  ['a real success', 'Running altool...\nNo errors uploading \'app.ipa\'\nUPLOAD SUCCEEDED with no errors', 0, true],
];
for (const [label, out, exit, good] of cases) {
  const r = runStep(out, exit);
  const said = /Uploaded build 42/.test(r.out);
  if (good) ok(r.code === 0 && said, `TestFlight upload: ${label} → the step passes and says "Uploaded"`);
  else ok(r.code !== 0 && !said && /::error::/.test(r.out), `TestFlight upload: ${label} → the step fails and never says "Uploaded"`);
}
console.log(fails ? `\n${fails} workflow checks failed.` : `\nAll ${passes} workflow checks passed.`);
process.exit(fails ? 1 : 0);
