#!/usr/bin/env node

import { realpathSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { initSCF } from '../plugins/personas/engineer/scripts/scf-client.js';
import { requireRepoRoot } from '../plugins/personas/engineer/src/plugin-locator.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const TEMPLATES_DIR = path.join(__dirname, 'framework-plugin-template');
let REPO_ROOT;
let PLUGINS_DIR;
let MARKETPLACE_FILE;

const REGION_NAMES = {
  americas: 'Americas',
  apac: 'APAC',
  emea: 'EMEA',
  general: 'Global',
};

const COUNTRY_CODES_3_TO_2 = {
  usa: 'US', can: 'CA', mex: 'MX', bra: 'BR', arg: 'AR', chl: 'CL', col: 'CO',
  gbr: 'GB', deu: 'DE', fra: 'FR', ita: 'IT', esp: 'ES', nld: 'NL', che: 'CH',
  irl: 'IE', bel: 'BE', aut: 'AT', swe: 'SE', nor: 'NO', dnk: 'DK', fin: 'FI',
  pol: 'PL', cze: 'CZ', hun: 'HU', rou: 'RO', bgr: 'BG', grc: 'GR', prt: 'PT',
  jpn: 'JP', kor: 'KR', chn: 'CN', twn: 'TW', hkg: 'HK', sgp: 'SG', ind: 'IN',
  idn: 'ID', tha: 'TH', vnm: 'VN', phl: 'PH', mys: 'MY', aus: 'AU', nzl: 'NZ',
  isr: 'IL', are: 'AE', sau: 'SA', qat: 'QA', kwt: 'KW', bhr: 'BH', omn: 'OM',
  zaf: 'ZA', egy: 'EG', nga: 'NG', ken: 'KE',
  bhs: 'BS', bmu: 'BM', cym: 'KY', bra: 'BR',
};

function parseArgs(argv) {
  const args = argv.slice(2);
  const opts = {
    depth: 'stub',
    slug: null,
    register: true,
    force: false,
    offline: false,
    dryRun: false,
    positional: [],
  };
  for (const a of args) {
    if (a === '--no-register') opts.register = false;
    else if (a === '--force') opts.force = true;
    else if (a === '--offline') opts.offline = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a.startsWith('--depth=')) opts.depth = a.slice('--depth='.length).toLowerCase();
    else if (a.startsWith('--slug=')) opts.slug = a.slice('--slug='.length);
    else if (a.startsWith('--help') || a === '-h') opts.help = true;
    else opts.positional.push(a);
  }
  return opts;
}

function usage() {
  return `Usage: node tools/scaffold-framework.js <scf-framework-id-or-label> [options]

Generate a new framework plugin stub from the SCF crosswalk.

Options:
  --depth=stub|reference     Template depth. Default: stub.
  --slug=<name>              Override auto-derived plugin slug.
  --no-register              Skip writing to marketplace.json.
  --force                    Overwrite existing plugin directory.
  --offline                  Use cached SCF data only.
  --dry-run                  Print actions without touching the filesystem.

Examples:
  node tools/scaffold-framework.js apac-sgp-pdpa-2012
  node tools/scaffold-framework.js "Singapore PDPA" --depth=reference
`;
}

function deriveSlug(frameworkId) {
  let slug = frameworkId.toLowerCase();
  slug = slug.replace(/^(americas|amaericas|apac|emea|general)-/, '');
  slug = slug.replace(/-\d{4}$/, '');
  slug = slug.replace(/-+/g, '-').replace(/^-|-$/g, '');
  return slug;
}

function deriveNamespace(slug) {
  return slug;
}

function deriveRegion(frameworkId) {
  const m = frameworkId.match(/^(americas|amaericas|apac|emea|general)-/);
  if (!m) return { slug: 'general', display: 'Global' };
  const slug = m[1] === 'amaericas' ? 'americas' : m[1];
  return { slug, display: REGION_NAMES[slug] };
}

function deriveCountry(frameworkId) {
  const parts = frameworkId.toLowerCase().split('-');
  if (parts.length < 2) return '';
  const candidate = parts[1];
  if (candidate.length !== 3) return '';
  return COUNTRY_CODES_3_TO_2[candidate] || candidate.toUpperCase();
}

async function loadTemplate(depth, relativePath) {
  const filePath = path.join(TEMPLATES_DIR, depth, relativePath);
  return fs.readFile(filePath, 'utf8');
}

function fillTemplate(template, vars) {
  return template.replace(/\{\{(\w+)\}\}/g, (match, key) => {
    if (key in vars) return vars[key];
    throw new Error(`Template referenced unknown variable: {{${key}}}`);
  });
}

async function walkTemplate(depth) {
  const root = path.join(TEMPLATES_DIR, depth);
  const out = [];
  async function walk(dir, prefix) {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const e of entries) {
      const rel = path.join(prefix, e.name);
      if (e.isDirectory()) await walk(path.join(dir, e.name), rel);
      else if (e.name.endsWith('.tmpl')) out.push(rel);
    }
  }
  await walk(root, '');
  return out;
}

function targetForTemplate(tmplRelPath, slug) {
  const withoutTmpl = tmplRelPath.replace(/\.tmpl$/, '');
  const parts = withoutTmpl.split(path.sep);
  // skills/SKILL.md.tmpl is the framework's expert skill; the others keep their folder name.
  if (parts.length === 2 && parts[0] === 'skills' && parts[1] === 'SKILL.md') {
    return path.join('skills', `${slug}-expert`, 'SKILL.md');
  }
  return withoutTmpl;
}

async function registerInMarketplace({ slug, description, source }) {
  const raw = await fs.readFile(MARKETPLACE_FILE, 'utf8');
  const mp = JSON.parse(raw);
  if (!Array.isArray(mp.plugins)) {
    throw new Error('marketplace.json missing plugins array');
  }
  if (mp.plugins.some(p => p.name === slug)) {
    return { alreadyRegistered: true };
  }
  await fs.writeFile(MARKETPLACE_FILE, appendPluginEntry(raw, { name: slug, source, description }));
  return { alreadyRegistered: false };
}

// Adds the entry as text. Serialising the whole file again would also rewrite
// every escape and line break in the entries that are already there.
function appendPluginEntry(raw, entry) {
  const expected = JSON.parse(raw);
  expected.plugins.push(entry);
  const block = JSON.stringify(entry, null, 2).replace(/^/gm, '    ');
  const updated = raw.replace(/\}(\s*\]\s*\}\s*)$/, (_, end) => `},\n${block}${end}`);
  let actual = null;
  try { actual = JSON.parse(updated); } catch {}
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error('marketplace.json does not end with the plugins array, so the entry was not added. Add it by hand, or rerun with --no-register');
  }
  return updated;
}

function suggestClosest(label, frameworks) {
  const needle = label.toLowerCase();
  const scored = frameworks.map(f => {
    const hay = (f.display_name + ' ' + f.framework_id).toLowerCase();
    let score = 0;
    if (hay.includes(needle)) score += 100;
    for (const token of needle.split(/[\s-_]+/).filter(Boolean)) {
      if (hay.includes(token)) score += 10;
    }
    return { f, score };
  });
  return scored.sort((a, b) => b.score - a.score).slice(0, 5).filter(x => x.score > 0).map(x => x.f);
}

async function main() {
  const opts = parseArgs(process.argv);
  if (opts.help || opts.positional.length === 0) {
    console.log(usage());
    process.exit(opts.help ? 0 : 1);
  }
  REPO_ROOT = await requireRepoRoot('scaffold-framework');
  PLUGINS_DIR = path.join(REPO_ROOT, 'plugins', 'frameworks');
  MARKETPLACE_FILE = path.join(REPO_ROOT, '.claude-plugin', 'marketplace.json');
  if (!['stub', 'reference'].includes(opts.depth)) {
    console.error(`Unknown depth: ${opts.depth}. Use --depth=stub or --depth=reference.`);
    process.exit(1);
  }

  const rawLabel = opts.positional[0];

  const scf = await initSCF({ offline: opts.offline });
  const frameworks = await scf.frameworks();
  let resolvedId = frameworks.find(f => f.framework_id === rawLabel)?.framework_id;
  if (!resolvedId) {
    resolvedId = await scf.resolveFrameworkId(rawLabel);
  }
  if (!resolvedId) {
    console.error(`✗ No SCF framework matched "${rawLabel}".`);
    const matches = suggestClosest(rawLabel, frameworks);
    if (matches.length > 0) {
      console.error('Closest matches:');
      for (const m of matches) {
        console.error(`  - ${m.framework_id}  ${m.display_name}`);
      }
    }
    process.exit(2);
  }

  const summary = frameworks.find(f => f.framework_id === resolvedId);

  const slug = (opts.slug || deriveSlug(resolvedId));
  if (!/^[a-z][a-z0-9-]*$/.test(slug)) {
    console.error(`✗ Derived slug "${slug}" is invalid. Use --slug=<name> to override.`);
    process.exit(1);
  }
  const namespace = deriveNamespace(slug);
  const region = deriveRegion(resolvedId);
  const country = deriveCountry(resolvedId);
  const pluginDir = path.join(PLUGINS_DIR, slug);
  const marketplaceSource = `./plugins/frameworks/${slug}`;

  let alreadyExists = false;
  try {
    await fs.access(pluginDir);
    alreadyExists = true;
  } catch {}
  if (alreadyExists && !opts.force) {
    console.error(`✗ Plugin directory already exists: ${path.relative(REPO_ROOT, pluginDir)}`);
    console.error('  Use --force to overwrite, or --slug=<other> to pick a different name.');
    process.exit(3);
  }

  const vars = {
    SLUG: slug,
    NAMESPACE: namespace,
    DISPLAY_NAME: summary.display_name,
    SCF_FRAMEWORK_ID: resolvedId,
    SCF_CONTROLS_MAPPED: String(summary.scf_controls_mapped ?? 0),
    FRAMEWORK_CONTROLS_MAPPED: String(summary.framework_controls_mapped ?? 0),
    REGION: region.display,
    COUNTRY: country || 'TBD',
  };

  const templateFiles = await walkTemplate(opts.depth);

  console.log(`Scaffolding framework plugin "${slug}" at ${opts.depth} depth`);
  console.log(`  SCF framework:   ${resolvedId}`);
  console.log(`  Display name:    ${summary.display_name}`);
  console.log(`  Region/country:  ${region.display} / ${country || '?'}`);
  console.log(`  SCF controls:    ${summary.scf_controls_mapped} mapped to ${summary.framework_controls_mapped} framework controls`);
  console.log(`  Plugin dir:      ${path.relative(REPO_ROOT, pluginDir)}`);
  console.log('');

  if (opts.dryRun) {
    console.log('[dry-run] Would create:');
    for (const tmpl of templateFiles) {
      const target = targetForTemplate(tmpl, slug);
      const targetFull = (target === 'plugin.json')
        ? path.join(pluginDir, '.claude-plugin', target)
        : path.join(pluginDir, target);
      console.log(`  ${path.relative(REPO_ROOT, targetFull)}`);
    }
    if (opts.register) console.log('[dry-run] Would register in .claude-plugin/marketplace.json');
    return;
  }

  await fs.mkdir(pluginDir, { recursive: true });
  const written = [];
  for (const tmpl of templateFiles) {
    const raw = await loadTemplate(opts.depth, tmpl);
    const rendered = fillTemplate(raw, vars);
    const target = targetForTemplate(tmpl, slug);
    const targetFull = (target === 'plugin.json')
      ? path.join(pluginDir, '.claude-plugin', target)
      : path.join(pluginDir, target);
    await fs.mkdir(path.dirname(targetFull), { recursive: true });
    await fs.writeFile(targetFull, rendered);
    written.push(path.relative(REPO_ROOT, targetFull));
  }

  for (const w of written) console.log(`  ✓ ${w}`);

  if (opts.register) {
    const description = `${summary.display_name} — ${opts.depth}-depth plugin backed by the SCF crosswalk (${summary.scf_controls_mapped} SCF → ${summary.framework_controls_mapped} framework controls).`;
    const { alreadyRegistered } = await registerInMarketplace({ slug, description, source: marketplaceSource });
    console.log(`  ${alreadyRegistered ? '=' : '✓'} marketplace.json ${alreadyRegistered ? 'entry already present' : 'registered'}`);
  }

  console.log('');
  console.log(`Done. Next:`);
  console.log(`  - Edit plugins/frameworks/${slug}/skills/${slug}-expert/SKILL.md and fill in the TODO sections.`);
  if (opts.depth === 'reference') {
    console.log(`  - Edit plugins/frameworks/${slug}/skills/{assess,scope,evidence-checklist}/SKILL.md for framework-specific assessment and evidence guidance.`);
  }
  console.log(`  - Commit and open a PR; CI will validate markdown and CODEOWNERS will route review.`);
}

if (import.meta.url === (() => { try { return pathToFileURL(realpathSync(process.argv[1])).href; } catch { return null; } })()) {
  main().catch(err => {
    console.error('✗ scaffold-framework failed:', err.message);
    if (process.env.DEBUG) console.error(err);
    process.exit(1);
  });
}
