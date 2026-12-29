import assert from 'node:assert/strict';
import test from 'node:test';
import { createSandbox } from '../helpers/sandbox.mjs';

const SCRIPT = 'plugins/personas/engineer/scripts/record-automation-metrics.js';

// The sizes of FedRAMP's Rev5 Class B, C and D control lists (rule FRC-CSF-BSL)
// and of the 20x KSI list. The script counts the entries in its own files, so a
// control that is lost, doubled or not inherited changes the total.
for (const [framework, total] of [['fedramp-low', 155], ['fedramp-moderate', 322], ['fedramp-high', 409], ['fedramp-20x-ksi', 46]]) {
  for (const provider of ['aws', 'azure', 'gcp', 'kubernetes']) {
    test(`${framework} on ${provider} counts ${total} controls, each either automated or manual`, async t => {
      const sandbox = createSandbox(t);
      const { code, stderr } = await sandbox.run(SCRIPT, [framework, provider, '--window-label=2026-W52']);
      assert.equal(code, 0, stderr);

      const rows = sandbox.files('grc-data/metrics').map(file => sandbox.readJson(`grc-data/metrics/${file}`));
      const value = Object.fromEntries(rows.map(row => [row.metric_id.replace('automation.', ''), row.value]));
      assert.equal(value.controls_total, total);
      assert.equal(value.controls_automated + value.controls_manual, total);
      // The KSI file has no Kubernetes checks, so none may be claimed.
      assert.equal(value.controls_automated > 0, `${framework} ${provider}` !== 'fedramp-20x-ksi kubernetes');
      assert.equal(value.coverage_pct, Math.round((value.controls_automated / total) * 100));
    });
  }
}

test('--dry-run prints the rows and writes nothing', async t => {
  const sandbox = createSandbox(t);
  const { code, stdout } = await sandbox.run(SCRIPT, ['fedramp-low', 'aws', '--dry-run']);
  assert.equal(code, 0);
  assert.match(stdout, /automation\.controls_total/);
  assert.deepEqual(sandbox.files(), []);
});

test('more automated controls than there are controls is an error', async t => {
  const sandbox = createSandbox(t);
  const { code, stderr } = await sandbox.run(SCRIPT, ['soc2', '--controls-total=10', '--controls-automated=11']);
  assert.notEqual(code, 0);
  assert.match(stderr, /cannot exceed/);
  assert.deepEqual(sandbox.files(), []);
});
