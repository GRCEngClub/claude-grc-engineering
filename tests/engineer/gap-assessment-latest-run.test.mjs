import test from 'node:test';
import assert from 'node:assert/strict';
import { latestRunPerResource } from '../../plugins/personas/engineer/scripts/gap-assessment.js';

const doc = (source, id, runId, at, status = 'pass') => ({
  source, run_id: runId, collected_at: at,
  resource: { type: 'github_repository', id },
  evaluations: [{ control_framework: 'SCF', control_id: 'CHG-02', status }]
});
const ids = r => r.map(d => `${d.source}/${d.resource.id}/${d.run_id}`).sort();

test('older run for the same resource is dropped', () => {
  const r = latestRunPerResource([
    doc('gh', 'o/r', 'run1', '2026-01-01T00:00:00Z', 'fail'),
    doc('gh', 'o/r', 'run2', '2026-01-02T00:00:00Z', 'pass')
  ]);
  assert.deepEqual(ids(r), ['gh/o/r/run2']);
});

test('input order does not matter', () => {
  const r = latestRunPerResource([
    doc('gh', 'o/r', 'run2', '2026-01-02T00:00:00Z'),
    doc('gh', 'o/r', 'run1', '2026-01-01T00:00:00Z')
  ]);
  assert.deepEqual(ids(r), ['gh/o/r/run2']);
});

test('resources only present in an older run are kept (partial-scope runs)', () => {
  const r = latestRunPerResource([
    doc('gh', 'o/a', 'run1', '2026-01-01T00:00:00Z'),
    doc('gh', 'o/b', 'run1', '2026-01-01T00:00:00Z'),
    doc('gh', 'o/a', 'run2', '2026-01-02T00:00:00Z')
  ]);
  assert.deepEqual(ids(r), ['gh/o/a/run2', 'gh/o/b/run1']);
});

test('same resource id under different sources is independent', () => {
  const r = latestRunPerResource([
    doc('aws', 'x', 'run1', '2026-01-01T00:00:00Z'),
    doc('gh', 'x', 'run2', '2026-01-02T00:00:00Z')
  ]);
  assert.equal(r.length, 2);
});

test('the same resource id in another account or region is another resource', () => {
  const at = (day, account_id, region) => {
    const d = doc('aws-inspector', 'ebs-us-east-1', `run${day}`, `2026-01-0${day}T00:00:00Z`);
    return { ...d, resource: { ...d.resource, account_id, region } };
  };
  const r = latestRunPerResource([at(1, 'A', 'us-east-1'), at(2, 'B', 'us-east-1'), at(3, 'B', 'eu-west-1'), at(4, 'B', 'us-east-1')]);
  assert.deepEqual(r.map(d => d.run_id), ['run1', 'run3', 'run4']);
});

test('multiple documents for one resource in the latest run are all kept', () => {
  const r = latestRunPerResource([
    doc('gh', 'o/r', 'run2', '2026-01-02T00:00:00Z'),
    doc('gh', 'o/r', 'run2', '2026-01-02T00:00:01Z'),
    doc('gh', 'o/r', 'run1', '2026-01-01T00:00:00Z')
  ]);
  // latest collected_at is run2; both run2 docs survive
  assert.deepEqual(ids(r), ['gh/o/r/run2', 'gh/o/r/run2']);
});

test('unparseable collected_at loses to a valid timestamp regardless of order', () => {
  for (const order of [0, 1]) {
    const docs = [doc('gh', 'o/r', 'bad', 'not-a-date'), doc('gh', 'o/r', 'good', '2026-01-01T00:00:00Z')];
    const r = latestRunPerResource(order ? docs.reverse() : docs);
    assert.deepEqual(ids(r), ['gh/o/r/good']);
  }
});

test('runs sharing the newest timestamp are all kept (upstream scenario fixtures rely on this)', () => {
  const r = latestRunPerResource([
    doc('slack', 'T1', 'fixture-pass', '2026-04-30T00:00:00Z', 'pass'),
    doc('slack', 'T1', 'fixture-fail', '2026-04-30T00:00:00Z', 'fail'),
    doc('slack', 'T1', 'fixture-old', '2026-04-29T00:00:00Z', 'fail')
  ]);
  assert.deepEqual(ids(r), ['slack/T1/fixture-fail', 'slack/T1/fixture-pass']);
});

test('all timestamps unparseable: nothing dropped (previous behaviour)', () => {
  const r = latestRunPerResource([doc('gh', 'o/r', 'r1', 'x'), doc('gh', 'o/r', 'r2', 'y')]);
  assert.equal(r.length, 2);
});

test('empty input', () => assert.deepEqual(latestRunPerResource([]), []));
