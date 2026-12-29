// Installs the synthetic crosswalk in tests/fixtures/scf as an offline SCF cache.
import fs from 'node:fs';
import { repoPath } from './sandbox.mjs';

export function installCrosswalk(sandbox) {
  const { version, controls, frameworks } = JSON.parse(fs.readFileSync(repoPath('tests/fixtures/scf/crosswalk.json'), 'utf8'));
  const put = (file, data) => sandbox.write(`~/scf/${file}`, data);
  put('_unknown/api/summary.json', { scf_version: version });
  put(`${version}/api/crosswalks.json`, {
    frameworks: Object.entries(frameworks).map(([framework_id, f]) => ({ framework_id, display_name: f.display_name, framework_controls_mapped: f.total })),
  });
  for (const [control_id, control] of Object.entries(controls)) put(`${version}/api/controls/${control_id}.json`, { control_id, ...control });
  for (const [id, f] of Object.entries(frameworks)) put(`${version}/api/crosswalks/${id}.json`, { scf_to_framework: { mappings: f.mappings } });
  return { CLAUDE_GRC_SCF_CACHE: sandbox.path('~/scf'), CLAUDE_GRC_SCF_OFFLINE: '1' };
}
