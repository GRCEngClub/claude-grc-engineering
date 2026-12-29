// The evidence commands in config/frameworks/ and config/providers/ run in someone's production
// account, and their output goes to an auditor. These tests read all of them.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test, { describe } from 'node:test';
import yaml from '../../plugins/personas/engineer/vendor/js-yaml.cjs';
import { buildEvidenceScript, EVIDENCE_PROVIDERS } from '../../plugins/personas/engineer/src/evidence-script.js';
import { findEvidenceTopics } from '../../plugins/personas/engineer/src/config-loader.js';
import { createSandbox, repoPath } from '../helpers/sandbox.mjs';

const CONFIG = repoPath('plugins/personas/engineer/config');
const { settings, ...inputs } = yaml.load(fs.readFileSync(path.join(CONFIG, 'evidence-inputs.yaml'), 'utf8'));

const topics = EVIDENCE_PROVIDERS.flatMap(provider => Object.entries(yaml.load(fs.readFileSync(path.join(CONFIG, 'providers', `${provider}.yaml`), 'utf8')).topics)
  .map(([key, topic]) => ({ id: `topic ${key}`, provider, title: topic.name, ...topic })));

// Every control and topic with commands: { id, provider, title, commands, evidence_script }.
const tests = ['nist800-53', 'fedramp', 'export-control'].flatMap(dir => fs.readdirSync(path.join(CONFIG, 'frameworks', dir))
  .flatMap(file => Object.entries(yaml.load(fs.readFileSync(path.join(CONFIG, 'frameworks', dir, file), 'utf8')).controls ?? {})))
  .flatMap(([id, control]) => Object.entries(control?.cloud_tests ?? {}).map(([provider, commands]) => ({ id, provider, title: control.title, ...commands })))
  .concat(topics.filter(topic => topic.commands));
const commands = tests.flatMap(({ id, provider, commands: list = [] }) => list.map(command => ({ where: `${id} ${provider}`, provider, ...command })));
const lists = Object.entries(inputs).flatMap(([provider, all]) => Object.entries(all).map(([name, input]) => ({ where: `${provider}.${name}`, provider, name, ...input })));
const shell = [
  ...commands.map(({ where, cmd }) => ({ where, text: cmd })),
  ...tests.filter(t => t.evidence_script).map(t => ({ where: `${t.id} ${t.provider} evidence_script`, text: t.evidence_script })),
  ...lists.map(({ where, list }) => ({ where: `list of ${where}`, text: list })),
];

const runtime = fs.readFileSync(path.join(CONFIG, '../src/evidence-runtime.sh'), 'utf8').replace(/^\s*#.*$/gm, '');

const none = (problems, message) => assert.deepEqual(problems, [], message);

test('the commands are found', () => {
  assert.ok(commands.length > 1000, `only ${commands.length} commands`);
  assert.deepEqual([...new Set(tests.map(t => t.provider))].sort(), [...EVIDENCE_PROVIDERS].sort());
  assert.deepEqual(Object.keys(inputs).sort(), [...EVIDENCE_PROVIDERS].sort());
});

test('every variable a command uses is one that its for_each or needs provides', () => {
  none(commands.flatMap(({ where, provider, cmd, for_each: input, needs = [] }) => {
    const { variables = [], needs: inherited = [] } = inputs[provider][input] ?? {};
    const known = [...needs, ...inherited, ...variables];
    const used = [...cmd.matchAll(/(?<!\\)\$\{?([A-Z][A-Z0-9_]+)/g)].map(m => m[1]);
    return [
      ...used.filter(name => !known.includes(name)).map(name => `${where}: nothing sets $${name}`),
      ...(input && !used.some(name => variables.includes(name)) ? [`${where}: runs once per ${input} but does not use it`] : []),
      ...needs.filter(name => !used.includes(name)).map(name => `${where}: asks for ${name} but does not use it`),
    ];
  }));
});

test('every topic can be found by its own name, and has commands or says how to get the evidence', () => {
  none(topics.flatMap(({ id, provider, name, keywords, commands: list, manual }) => {
    const siblings = Object.fromEntries(topics.filter(t => t.provider === provider).map(t => [t.id, t]));
    return [
      ...(findEvidenceTopics(name, siblings).map(t => t.name).join() === name ? [] : [`${provider} ${id}: "${name}" finds ${findEvidenceTopics(name, siblings).map(t => t.name).join(', ') || 'nothing'}`]),
      ...(Boolean(list?.length) === Boolean(manual) ? [`${provider} ${id}: needs either commands or manual`] : []),
      ...keywords.filter(word => word !== word.toLowerCase()).map(word => `${provider} ${id}: ${word} never matches, because descriptions are compared in lower case`),
    ];
  }));
});

test('no command holds a placeholder', () => {
  // Words the CLIs define. Anything else in capitals is a value the user would have to fill in.
  const words = new Set(['GET', 'SELF', 'ACCOUNT', 'MONTHLY', 'REGIONAL', 'CLOUDFRONT', 'ALARM', 'COMPLETED', 'CREATE_COMPLETE', 'UPDATE_COMPLETE', 'SERVICE_CONTROL_POLICY', 'AWS']);
  // Example tag names and values. A tag filter that matches nothing returns nothing, so they are safe to run.
  const tagFilter = /--tag-filters \S+/g;
  none(shell.flatMap(({ where, text }) => text.split('\n').flatMap(line => {
    const call = /(?:^|[\s(])(?:aws|az|gcloud|kubectl|bq|helm) .*/.exec(line)?.[0];
    if (!call || /^\s*(echo|#)/.test(line)) return [];
    const bare = call.replace(/'[^']*'|"[^"]*"/g, 'quoted').replace(tagFilter, '');
    const found = [
      ...[...bare.matchAll(/(?<=[ =/,])[A-Z][A-Z0-9_-]{2,}(?=[ ,/]|$)/g)].map(m => m[0]).filter(word => !words.has(word)),
      ...(call.match(/<[A-Za-z][\w -]*>|\bYOUR[_-]\w+|\b[A-Z]+_(?:ID|NAME|ARN)\b(?<!\$\{?\w+)|\{\{|\bREPLACE\w*/g) ?? []),
    ];
    return found.map(word => `${where}: ${word} in ${call.trim().slice(0, 120)}`);
  })));
});

test('every input can be listed, is used, and describes what it provides', () => {
  const used = new Set(commands.filter(c => c.for_each).map(c => `${c.provider}.${c.for_each}`));
  none(commands.filter(c => c.for_each && !inputs[c.provider][c.for_each]).map(c => `${c.where}: no input named ${c.for_each}`));
  none(lists.flatMap(({ where, label, variables, example, list, needs = [] }) => [
    ...(used.has(where) ? [] : [`${where}: no command uses it`]),
    ...(label && list ? [] : [`${where}: needs a label and a list command`]),
    ...(variables?.length && variables.length === example?.length ? [] : [`${where}: the example row does not match the variables`]),
    ...needs.filter(name => !settings[name]).map(name => `${where}: ${name} is not a setting`),
  ]));
});

test('every setting is described and used', () => {
  const needed = new Set([...commands, ...lists].flatMap(item => item.needs ?? []));
  assert.deepEqual(Object.keys(settings).sort(), [...needed].sort());
  none(Object.entries(settings).filter(([, text]) => !text).map(([name]) => name));
});

test('the commands only read', () => {
  const reads = {
    aws: /^(batch-get|describe|filter|get|list|lookup|simulate|validate)-|^(ls|scan)$/,
    az: /^(list|show|query|summarize|graph)(-|$)|^rest$/,
    kubectl: /^(get|auth|version|logs|cluster-info|api-resources|config)$/,
    gcloud: /^(describe|du|get|list|ls|read|search)(-|$)|^export$/, // `policy export` prints the policy
    bq: /^ls$/,
    helm: /^(list|history)$/,
  };
  none(shell.flatMap(({ where, text }) => [...text.matchAll(/(?:^|[|;&(]|\bdo|\bthen|\belse|!)[ \t]*(aws|az|gcloud|kubectl|bq|helm)((?:[ \t]+[a-z][\w-]*(?![\w/.:-]))+)/gm)].flatMap(([, tool, rest]) => {
    const parts = rest.trim().split(/\s+/);
    if (parts.join(' ') === 'config get-value project') parts.pop();
    const verb = tool === 'aws' ? parts[1] : ['az', 'gcloud'].includes(tool) ? parts.at(-1) : parts[0];
    return reads[tool].test(verb) ? [] : [`${where}: ${tool} ${parts.join(' ')}`];
  })));
  none([...shell, { where: 'evidence-runtime.sh', text: runtime }].filter(({ text }) => /\baz rest (?![^|\n]*--method GET)/.test(text)).map(({ where }) => `${where}: az rest without --method GET`));
  none(shell.filter(({ text }) => /--output-path|--file-name|(?<![<>\d])>(?!\s*\/dev\/null|[&=(])\s*[\w./"$]/.test(text.replace(/'[^']*'|"[^"]*"/g, 'quoted'))).map(({ where }) => `${where}: writes a file`));
});

test('no command stops at the first page of a list without saying so', () => {
  none(shell.flatMap(({ where, text }) => [
    // These answers hold one page. The helpers in src/evidence-runtime.sh read the rest.
    [/\baz rest\b[^|\n]*--query '\s*value\b/, 'use graph_list'],
    [/\baz graph query\b/, 'use resource_graph'],
    [/\bresource_graph "(?![^"]*\| project id\b)/, 'project id, or Azure returns only the first page'],
    // These stop early unless told otherwise.
    [/\baz ad (sp|app) list\b(?![^|\n]*--(all|filter)\b)/, 'stops at 100 without --all'],
    [/\baz devops project list\b(?![^|\n]*--top \d)/, 'stops at 100 without --top'],
    [/\baz iot hub device-identity list\b(?![^|\n]*--top -1\b)/, 'stops at 1000 without --top -1'],
    [/\baz monitor activity-log list\b(?![^|\n]*--max-events \d)/, 'stops at 50 without --max-events'],
    // The filter runs after the limit, so a low limit hides matches.
    [/\baz monitor activity-log list\b(?![^|\n]*--max-events \d{5})[^|\n]*--query ['"]\[\?/, 'filters a short list'],
    [/\baz storage blob list\b(?![^|\n]*--num-results)/, 'stops at 5000 without --num-results'],
    [/\bbq ls\b(?![^|\n]*--max_results)/, 'stops at 50 without --max_results'],
    [/\bhelm list\b(?![^|\n]*--max 0\b)/, 'stops at 256 without --max 0'],
    // With --max-results or --limit the AWS CLI reads one page, which can be empty although there are results.
    [/\baws [^|\n]*--(max-results|limit)\b/, 'use --max-items'],
    // With --output text the AWS CLI applies the query to each page.
    [/\baws [^|\n]*--query [^|\n]*(sort_by|max_by|length)\([^|\n]*--output text/, 'use --output json'],
    // This operation requires a page size.
    [/\bcognito-idp list-user-pools\b(?![^|\n]*--cli-input-json '\{"MaxResults":60\}')/, 'pass MaxResults with --cli-input-json'],
  ].filter(([pattern]) => pattern.test(text)).map(([, problem]) => `${where}: ${problem}`)));
});

test('no command has one of these known mistakes', () => {
  none(shell.flatMap(({ where, text }) => [
    [/\baws (support|artifact) (?![^|\n]*--region )/, 'this API is not served from every Region'],
    [/\bget-credential-report\b/, 'use credential_report, which waits for the report'],
    [/\baz [^|\n]*(port|Port)\w*\s*[!=]=\s*`\d+`/, 'Azure returns ports as text'],
    [/\bauth can-i\b(?![^|\n]*--namespace=)[^|\n]*serviceaccount:\$/, 'checks the namespace of the current context'],
    [/\bkms keys describe\b[^|\n]*primary\./, 'asymmetric keys have no primary version'],
    [/--show-occurrences\b(?!-from)(?![^|\n]*--occurrence-filter)/, 'leaves vulnerabilities out by default'],
    [/--show-occurrences\b(?!-from)(?![^|\n]*--show-occurrences-from=)/, 'covers only the ten newest images by default'],
    [/\bartifacts docker images list\b(?=[^|\n]*--sort-by)(?=[^|\n]*--limit)/, 'takes the limit before it sorts'],
    // Open to the internet is 0.0.0.0/0 and ::/0. A port can also be open as part of a range.
    [/^(?!.*\becho\b)(?=.*0\.0\.0\.0\/0)(?!.*::\/0)/m, 'misses rules that are open to every IPv6 address'],
    [/Name=ip-permission\.(from|to)-port/, 'misses port ranges, and matches the port and the address in different rules'],
    [/\|\| \(FromPort<=/, 'finds UDP rules too, so name the protocol next to the port'],
    [/\bfirewall-rules list\b[^|\n]*--filter=[^|\n]*(sourceRanges|allowed|ports)/, 'filter with jq, because gcloud leaves this to an API with other rules'],
  ].filter(([pattern]) => pattern.test(text)).map(([, problem]) => `${where}: ${problem}`)));
});

test('the commands print no secrets', () => {
  const secrets = /get-session-token|get-secret-value|with-decryption|print-(access|identity)-token|get-access-token|get-authorization-token|versions access|\bkeys list\b[^|\n]*(storage|cosmosdb|redis)|storage account keys|appsettings list(?![^|\n]*--query '\[\]\.name')|list-connection-strings|admin user show/;
  none(shell.filter(({ text }) => secrets.test(text)).map(({ where }) => where));
  // Names and types of Kubernetes secrets are evidence. The data in them is not.
  none(shell.filter(({ text }) => /kubectl get secrets?\b(?![^\n]*\| (jq (-\w+ )*'[^']*\{|jq (-\w+ )*'[^']*\.metadata\.name|wc|grep -c))/.test(text) || /\.data\b/.test(text)).map(({ where }) => where));
  none(shell.filter(({ text }) => /\bcompute (instances|project-info) describe\b(?![^|\n]*(--format=['"]?(value|json|table)\((?!metadata|commonInstanceMetadata)|\| metadata_items))/.test(text)).map(({ where }) => `${where}: prints startup scripts`));
  none(shell.filter(({ text }) => /\b(get-function-configuration|list-functions|functions describe)\b/.test(text) && !/--query|--format/.test(text)).map(({ where }) => `${where}: prints environment variables`));
});

test('SC-7(5) kubernetes: only a policy that covers every pod and allows nothing counts as default deny', async t => {
  const sandbox = createSandbox(t);
  const policy = (name, spec) => ({ metadata: { namespace: 'shop', name }, spec });
  sandbox.stubCommand('kubectl', [{ args: ['get', 'networkpolicies'], json: { items: [
    policy('deny-in', { podSelector: {}, policyTypes: ['Ingress'] }),
    policy('deny-out-allow-in', { podSelector: {}, policyTypes: ['Ingress', 'Egress'], ingress: [{}] }),
    policy('allow-all', { podSelector: {}, policyTypes: ['Ingress'], ingress: [{}] }),
    policy('one-app', { podSelector: { matchLabels: { app: 'web' } }, policyTypes: ['Ingress', 'Egress'] }),
  ] } }]);
  const { cmd } = commands.find(c => c.where === 'SC-7(5) kubernetes' && /deny all traffic/.test(c.description));
  const { stdout } = await sandbox.run(sandbox.write('check.sh', cmd));
  assert.deepEqual([...stdout.matchAll(/"name": "([^"]+)",\s+"denies": \[\s+"(\w+)"\s+\]/g)].map(m => [m[1], m[2]]), [['deny-in', 'Ingress'], ['deny-out-allow-in', 'Egress']]);
});

test('the checks for ports open to the internet find ranges and IPv6, and leave private and deny rules out', async t => {
  const rule = (name, more) => ({ name, direction: 'INGRESS', disabled: false, sourceRanges: ['0.0.0.0/0'], allowed: [{ IPProtocol: 'tcp', ports: ['22'] }], ...more });
  const sandbox = createSandbox(t);
  sandbox.stubCommand('gcloud', [{ args: ['firewall-rules', 'list'], json: [
    rule('ssh'), rule('ipv6', { sourceRanges: ['::/0'] }), rule('range', { allowed: [{ IPProtocol: 'tcp', ports: ['80', '20-30'] }] }),
    rule('any-port', { allowed: [{ IPProtocol: 'tcp' }] }), rule('all', { allowed: [{ IPProtocol: 'all' }] }), rule('web', { allowed: [{ IPProtocol: 'tcp', ports: ['443', '1000-2200'] }] }),
    rule('private', { sourceRanges: ['10.0.0.0/8'] }), rule('tagged', { sourceRanges: undefined, sourceTags: ['web'] }), rule('off', { disabled: true }),
    rule('out', { direction: 'EGRESS', sourceRanges: undefined }), rule('deny', { allowed: undefined, denied: [{ IPProtocol: 'all' }] }),
  ] }]);
  const names = async where => {
    const { cmd } = commands.find(c => c.where === where && /firewall-rules list/.test(c.cmd) && /0\.0\.0\.0/.test(c.cmd));
    const { stdout } = await sandbox.run(sandbox.write('check.sh', cmd));
    return stdout.trim().split('\n').map(line => JSON.parse(line).name);
  };
  const ssh = ['ssh', 'ipv6', 'range', 'any-port', 'all'];
  assert.deepEqual(await names('AC-17 gcp'), ssh);
  assert.deepEqual(await names('SC-7 gcp'), [...ssh, 'web']);
  assert.deepEqual(await names('topic network_security gcp'), [...ssh, 'web']);
});

test('the pod checks read the container, the pod and the init containers', async t => {
  const sandbox = createSandbox(t);
  const pod = (name, spec) => ({ metadata: { namespace: 'shop', name }, spec });
  sandbox.stubCommand('kubectl', [{ args: ['get', 'pods'], json: { items: [
    pod('inherits', { securityContext: { runAsNonRoot: true }, containers: [{ name: 'a' }] }),
    pod('overrides', { securityContext: { runAsUser: 1000, runAsNonRoot: true }, containers: [{ name: 'a', securityContext: { runAsUser: 0, runAsNonRoot: false } }] }),
    pod('user', { containers: [{ name: 'a', securityContext: { runAsUser: 1000 } }] }),
    pod('init', { securityContext: { runAsUser: 1000 }, containers: [{ name: 'a' }], initContainers: [{ name: 'setup', securityContext: { privileged: true, runAsUser: 0 } }] }),
    pod('unset', { containers: [{ name: 'a', env: [{ name: 'API_TOKEN', value: 'hunter2' }, { name: 'DB_KEY', valueFrom: { secretKeyRef: { name: 'db', key: 'x' } } }] }] }),
  ] } }]);
  const run = async (topic, description) => {
    const { cmd } = commands.find(c => c.where === `topic ${topic} kubernetes` && description.test(c.description));
    const { stdout } = await sandbox.run(sandbox.write('check.sh', cmd));
    assert.doesNotMatch(stdout, /hunter2/);
    return stdout.trim().split('\n').map(line => JSON.parse(line)).map(({ pod: name, container }) => `${name}/${container}`);
  };
  assert.deepEqual(await run('pod_security', /can run as root/), ['overrides/a', 'init/setup', 'unset/a']);
  assert.deepEqual(await run('pod_security', /privileged/), ['init/setup']);
  assert.deepEqual(await run('secrets', /hold a plain value/), ['unset/a']);
});

test('the API server check finds the encryption option however it is passed', async t => {
  const sandbox = createSandbox(t);
  const server = (name, container) => ({ metadata: { name }, spec: { containers: [{ name, ...container }] } });
  sandbox.stubCommand('kubectl', [{ args: ['get', 'pods'], json: { items: [
    server('one-word', { command: ['kube-apiserver', '--encryption-provider-config=/a.yaml', '--v=2'] }),
    server('two-words', { command: ['kube-apiserver', '--encryption-provider-config', '/b.yaml'] }),
    server('args', { command: ['kube-apiserver'], args: ['--v=2', '--encryption-provider-config=/c.yaml'] }),
    server('shell', { command: ['/bin/sh', '-c', 'exec kube-apiserver --encryption-provider-config=/d.yaml --v=2'] }),
    server('off', { command: ['kube-apiserver', '--encryption-provider-config-automatic-reload=true'] }),
  ] } }]);
  const { cmd } = commands.find(c => c.where === 'topic secrets kubernetes' && /encrypts secrets at rest/.test(c.description));
  const { stdout } = await sandbox.run(sandbox.write('check.sh', cmd));
  assert.deepEqual(stdout.match(/\/\w\.yaml$/gm), ['/a.yaml', '/b.yaml', '/c.yaml', '/d.yaml']);
  assert.equal(stdout.trim().split('\n').length, 4);
});

// KMS answers UnsupportedOperationException for the others, which says nothing about their setup.
test('key rotation is checked only for keys that KMS can rotate', async t => {
  const keys = { symmetric: ['SYMMETRIC_DEFAULT', 'AWS_KMS'], signing: ['RSA_4096', 'AWS_KMS'], hmac: ['HMAC_256', 'AWS_KMS'], imported: ['SYMMETRIC_DEFAULT', 'EXTERNAL'] };
  const refused = { code: 254, stderr: 'An error occurred (UnsupportedOperationException) when calling the GetKeyRotationStatus operation:\n' };
  for (const { id, title, commands: list, evidence_script } of tests.filter(({ id, provider }) => provider === 'aws' && ['SC-12', 'topic kms_keys'].includes(id))) {
    const sandbox = createSandbox(t);
    sandbox.stubCommand('aws', [
      { args: ['sts', 'get-caller-identity'], stdout: '111122223333\tauditor\n' }, { args: ['configure', 'get', 'region'], stdout: 'eu-central-1\n' },
      { args: ['kms', 'list-keys'], stdout: `${Object.keys(keys).join('\n')}\n` },
      ...Object.entries(keys).flatMap(([key, [spec, origin]]) => [
        { args: ['describe-key', '--key-id', key, '--query', 'KeyMetadata.[KeySpec,Origin,KeyId]'], stdout: `${spec}\t${origin}\t${key}\n` },
        { args: ['describe-key', '--key-id', key, '--query', 'KeyMetadata.[KeyState,KeyManager,KeySpec,Origin]'], stdout: `Enabled\tCUSTOMER\t${spec}\t${origin}\n` },
        { args: ['describe-key', '--key-id', key], stdout: '{}\n' },
        { args: ['get-key-rotation-status', '--key-id', key], ...(key === 'symmetric' ? { stdout: '{"KeyRotationEnabled": true}\n' } : refused) },
      ]),
    ]);
    const { script } = await buildEvidenceScript({ title: id, provider: 'aws', controls: [{ id, title, commands: list, evidence_script }] });
    const { code, stdout } = await sandbox.run(sandbox.write('collect.sh', script));
    assert.equal(code, 0, stdout);
    assert.doesNotMatch(stdout, /NOT CONFIGURED/);
    assert.match(stdout, /automatic rotation of each key that supports it\n.*\n-- KEY_ID: symmetric\n\{"KeyRotationEnabled": true\}\n\n/);
    if (evidence_script) assert.equal(stdout.match(/KMS cannot rotate this kind of key automatically/g).length, 3);
  }
});

// Every control with commands is in one of these scripts, so they cover all the commands.
const size = 50;
const parts = EVIDENCE_PROVIDERS.flatMap(provider => {
  const controls = tests.filter(t => t.provider === provider);
  return Array.from({ length: Math.ceil(controls.length / size) }, (_, i) => ({ provider, part: i + 1, controls: controls.slice(i * size, (i + 1) * size) }));
});

describe('every command runs, and none looks complete when the cloud refuses it', { concurrency: 4 }, () => {
  for (const { provider, part, controls } of parts) {
    test(`${provider}, part ${part}`, t => runEverything(t, provider, controls));
  }
});

async function runEverything(t, provider, controls) {
  const sandbox = createSandbox(t);
  const { script, checks, settings: needed } = await buildEvidenceScript({ title: 'Everything', provider, controls });
  const file = sandbox.write('all.sh', script);
  execFileSync('bash', ['-n', file]);

  // Plain shell, because this answers thousands of calls.
  const signedIn = '"aws sts get-caller-identity --query "*|"aws configure get region"|"az account show --query "*|"gcloud config get-value "*|"gcloud projects describe p --format=value(projectId,projectNumber)"|"kubectl get --raw /version"|"kubectl config current-context"';
  for (const cli of ['aws', 'az', 'gcloud', 'kubectl', 'bq', 'helm']) {
    fs.writeFileSync(path.join(sandbox.bin, cli), `#!/bin/sh
case "${cli} $*" in ${signedIn}) echo p; exit 0 ;; esac
if [ "$REFUSE" ]; then echo "An error occurred (AccessDenied): not allowed" >&2; exit 254; fi
case "$*" in *generate-credential-report*) echo COMPLETE ;; *get-credential-report*) echo dXNlcgo= ;; *"--query Policy "*) echo '{}' ;; *"-o json"*) echo '{"items":[]}' ;; *text*|*tsv*|*value\\(*|*jsonpath*|*get-value*) printf 'a\\tb\\tc\\td\\n' ;; *) echo '{}' ;; esac
`, { mode: 0o755 });
  }
  fs.writeFileSync(path.join(sandbox.bin, 'sleep'), '#!/bin/sh\n', { mode: 0o755 });
  const env = Object.fromEntries(Object.keys(needed).map(name => [name, 'value']));
  const [answered, refused] = await Promise.all([{}, { REFUSE: '1' }].map(extra => sandbox.run(file, [], { env: { ...env, ...extra }, timeout: 120_000 })));

  for (const { stderr } of [answered, refused]) assert.doesNotMatch(stderr, /line \d+: |syntax error|command not found/);
  assert.equal(answered.code, 0, answered.stdout.match(/^INCOMPLETE.*/m)?.[0]);
  assert.match(answered.stdout, new RegExp(`finished: ${checks} checks, 0 incomplete, 0 skipped`));

  assert.equal(refused.code, 1);
  const calls = text => /(?:^|[|;&(]|\bdo|\bthen)\s*(aws|az|gcloud|kubectl|bq|helm|graph_list|resource_graph|object_tags|credential_report)\b/m.test(text);
  const cloudChecks = controls.flatMap(c => [...(c.evidence_script ? [c.evidence_script] : []), ...(c.commands ?? []).map(x => x.cmd)]).filter(calls).length;
  const complete = refused.stdout.split('\n>> ').slice(1).filter(section => !section.includes('INCOMPLETE'));
  assert.equal(complete.length, checks - cloudChecks, `these look complete: ${complete.map(s => s.split('\n')[0]).join('; ')}`);
  assert.match(refused.stdout, new RegExp(`finished: ${checks} checks, ${cloudChecks} incomplete, 0 skipped`));
}
