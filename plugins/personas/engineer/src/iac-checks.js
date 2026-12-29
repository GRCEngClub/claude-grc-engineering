// Checks used by scan-iac that work on parsed configuration rather than on text.
// Each returns an array of issues; an empty array means the check ran and passed.
// `null` means the resource could not be checked, which is not the same as a pass.

import { withoutQuotedBraces } from './terraform-blocks.js';

const ANYWHERE = ['0.0.0.0/0', '::/0'];
const ADMIN_PORTS = [
  { port: 22, check: 'open-ssh', label: 'SSH' },
  { port: 3389, check: 'open-rdp', label: 'RDP' },
];

// ── Network exposure ────────────────────────────────────────────────────────

const unquote = value => (/^"[^"$]*"$/.test(value ?? '') ? value.slice(1, -1) : null);
const quotedStrings = value => [...String(value ?? '').matchAll(/"([^"]*)"/g)].map(m => m[1]);

// Whether a rule applies is true, false, or null when an expression decides it.
const allOf = (...states) => (states.includes(false) ? false : states.includes(null) ? null : true);
const anyOf = (...states) => (states.includes(true) ? true : states.includes(null) ? null : false);
const equals = (value, expected) => (unquote(value) === null ? null : unquote(value).toLowerCase() === expected);

// True when nothing but literal text is left to judge. "${var.ip}/32" counts:
// whatever the address, the prefix keeps it from being the whole internet.
const isLiteral = value => value === null || value === 'null'
  || value.replace(/"(?:[^"$]*|[^"]*\/[1-9]\d*)"/g, '').replace(/[\s,[\]]/g, '') === '';

const includesAny = (values, wanted) => (values.some(v => quotedStrings(v).some(s => wanted.includes(s))) ? true : values.every(isLiteral) ? false : null);

function isUnset(value) {
  if (value === null || /^(?:null|\[\s*\])$/.test(value)) return true;
  return value.startsWith('[') ? false : null;
}

function portRange(from, to = from) {
  const number = value => (/^"?-?\d+"?$/.test(value ?? '') ? Number(String(value).replace(/"/g, '')) : null);
  const [low, high] = [number(from), number(to)];
  return low === null || high === null ? null : [low, high];
}

const parsePortSpec = spec => {
  if (spec === '*') return [0, 65535];
  const match = /^(\d+)(?:-(\d+))?$/.exec(spec);
  return match ? [Number(match[1]), Number(match[2] ?? match[1])] : null;
};

function portSpecs(...values) {
  const ranges = values.flatMap(quotedStrings).map(parsePortSpec);
  return ranges.length && values.every(isLiteral) ? ranges : [...ranges, null];
}

// What a rule exposes if it is open to the internet. A null in `ranges` stands
// for ports set by an expression.
function portIssues(ranges, what) {
  const known = ranges.filter(r => r !== null);
  if (known.some(([low, high]) => low <= 0 && high >= 65535)) {
    return [{
      check: 'open-all-ports',
      severity: 'CRITICAL',
      issue: `${what} allows all ports from the internet`,
      remediation: 'Apply least privilege: open only the ports the service needs',
      autoFixable: false,
    }];
  }
  const issues = ADMIN_PORTS.filter(({ port }) => known.some(([low, high]) => low <= port && port <= high)).map(({ port, check, label }) => ({
    check,
    severity: 'CRITICAL',
    issue: `${what} allows unrestricted ${label} access (0.0.0.0/0:${port})`,
    remediation: `Restrict ${label} to specific IP ranges or remove rule entirely`,
    autoFixable: false,
  }));
  if (issues.length || known.length === ranges.length) return issues;
  return [{
    check: 'open-ingress-unresolved',
    severity: 'MEDIUM',
    issue: `${what} allows traffic from the internet on ports this scanner cannot resolve`,
    remediation: 'Confirm the ports do not include SSH, RDP or other administrative services',
    autoFixable: false,
  }];
}

// rules: [{ open, carriesTcp, ranges }]. `open` is null when an expression decides
// whether the rule lets the internet in. Such a rule is harmless if its ports are;
// otherwise the resource could not be checked, unless another rule already fails it.
function exposureIssues(rules, what) {
  const issues = new Map();
  let unresolved = false;
  for (const { open, carriesTcp, ranges } of rules) {
    if (open === false || !carriesTcp) continue;
    const found = portIssues(ranges, what);
    if (open === null) unresolved ||= found.length > 0;
    else for (const issue of found) issues.set(issue.check, issue);
  }
  // The all-ports finding already covers SSH and RDP.
  if (issues.has('open-all-ports')) for (const { check } of ADMIN_PORTS) issues.delete(check);
  return issues.size === 0 && unresolved ? null : [...issues.values()];
}

function awsRule({ cidrs, protocol, from, to, inbound = true }) {
  const name = /^-?\d+$/.test(protocol ?? '') ? protocol : unquote(protocol);
  const all = name === '-1' || name === 'all';
  return {
    open: allOf(inbound, includesAny(cidrs, ANYWHERE)),
    carriesTcp: all || name === null || name === 'tcp' || name === '6',
    // With "-1" AWS opens every port and ignores the range, so a protocol set by
    // an expression leaves the ports open too.
    ranges: all ? [[0, 65535]] : name === null ? [portRange(from, to), null] : [portRange(from, to)],
  };
}

export const NETWORK_RESOURCES = {
  aws_security_group(own) {
    // `ingress = [...]` is the attribute form; its objects are not parsed here.
    if (own.attribute('ingress') !== null && !own.hasBlock('ingress')) return null;
    return exposureIssues(own.blocks('ingress').map(b => awsRule({
      cidrs: [b.cidr_blocks ?? null, b.ipv6_cidr_blocks ?? null], protocol: b.protocol, from: b.from_port, to: b.to_port,
    })), 'Security group');
  },
  aws_security_group_rule(own) {
    return exposureIssues([awsRule({
      inbound: equals(own.attribute('type'), 'ingress'),
      cidrs: [own.attribute('cidr_blocks'), own.attribute('ipv6_cidr_blocks')],
      protocol: own.attribute('protocol'), from: own.attribute('from_port'), to: own.attribute('to_port'),
    })], 'Security group rule');
  },
  aws_vpc_security_group_ingress_rule(own) {
    return exposureIssues([awsRule({
      cidrs: [own.attribute('cidr_ipv4'), own.attribute('cidr_ipv6')],
      protocol: own.attribute('ip_protocol'), from: own.attribute('from_port'), to: own.attribute('to_port'),
    })], 'Security group rule');
  },
  azurerm_network_security_group(own) {
    return exposureIssues(own.blocks('security_rule').map(b => azureRule(name => b[name] ?? null)), 'Network security group');
  },
  azurerm_network_security_rule(own) {
    return exposureIssues([azureRule(own.attribute)], 'Network security rule');
  },
  google_compute_firewall(own) {
    const [direction, disabled, ranges, tags, accounts] = ['direction', 'disabled', 'source_ranges', 'source_tags', 'source_service_accounts'].map(own.attribute);
    const open = allOf(
      direction === null || equals(direction, 'ingress'),
      disabled === null || disabled === 'false' ? true : disabled === 'true' ? false : null,
      // Google applies an ingress rule that names no source to every IPv4 address.
      anyOf(includesAny([ranges], ANYWHERE), allOf(isUnset(ranges), isUnset(tags), isUnset(accounts))),
    );
    return exposureIssues(own.blocks('allow').map(b => {
      const protocol = unquote(b.protocol);
      return {
        open,
        carriesTcp: protocol === null || ['tcp', 'all', '6'].includes(protocol),
        // No `ports` means every port of the protocol.
        ranges: isUnset(b.ports ?? null) ? [[0, 65535]] : portSpecs(b.ports),
      };
    }), 'Firewall rule');
  },
};

function azureRule(attribute) {
  const protocol = unquote(attribute('protocol'));
  return {
    open: allOf(
      equals(attribute('direction'), 'inbound'),
      equals(attribute('access'), 'allow'),
      includesAny([attribute('source_address_prefix'), attribute('source_address_prefixes')], [...ANYWHERE, '*', 'Internet', 'Any']),
    ),
    carriesTcp: protocol === null || ['tcp', '*'].includes(protocol.toLowerCase()),
    ranges: portSpecs(attribute('destination_port_range'), attribute('destination_port_ranges')),
  };
}

// ── IAM ─────────────────────────────────────────────────────────────────────

export const IAM_POLICY_RESOURCES = ['aws_iam_policy', 'aws_iam_role_policy', 'aws_iam_user_policy', 'aws_iam_group_policy'];

// The `{ ... }` around a position. `outline` is the text without the braces in strings.
function enclosingObject(text, outline, position) {
  const seek = (from, step, own, other) => {
    for (let i = from, depth = 0; i >= 0 && i < outline.length; i += step) {
      if (outline[i] === other) depth++;
      else if (outline[i] === own && depth-- === 0) return i;
    }
    return -1;
  };
  const [start, end] = [seek(position, -1, '{', '}'), seek(position, 1, '}', '{')];
  return start === -1 || end === -1 ? null : text.slice(start, end + 1);
}

const ACTION = /\bAction"?\s*[:=]\s*(\[[^\]]*\]|"(?:[^"$]|\$\{[^}]*\}|\$)*"|[^\n,}]*)/g;

// True when an expression decides at least one action, so it could be "*". Fixed
// text around an expression, as in "${var.service}:Get*", rules that out.
const hasUnknownAction = text => [...text.matchAll(ACTION)].some(([, value]) => value
  .replace(/"((?:[^"$]|\$\{[^}"]*\}|\$)*)"/g, (whole, inner) => (inner.replace(/\$\{[^}]*\}/g, '') ? '' : whole))
  .replace(/[\s,[\]]/g, '') !== '');

export function iamPolicyIssues(body) {
  // A policy taken from a data source, a file or a variable is not in this text.
  const effects = [...body.matchAll(/\bEffect"?\s*[:=]\s*(?:"(\w+)")?/g)];
  if (!effects.length) return null;
  const outline = withoutQuotedBraces(body);
  const statements = effects.filter(match => match[1] !== 'Deny').map(match => ({ allows: match[1] === 'Allow', text: enclosingObject(body, outline, match.index) }));
  const isWildcard = ({ text }) => text !== null && text.includes('"*"');
  if (statements.some(statement => statement.allows && isWildcard(statement))) {
    return [{
      check: 'wildcard-policy',
      severity: 'HIGH',
      issue: 'IAM policy allows full access to all resources (*)',
      remediation: 'Apply least privilege principle - restrict to specific resources',
      autoFixable: false,
    }];
  }
  // An effect or an action set by an expression could still allow everything.
  const unresolved = statement => statement.text === null || (!statement.allows && isWildcard(statement))
    || hasUnknownAction(statement.text);
  return statements.some(unresolved) ? null : [];
}

// ── Kubernetes workloads ────────────────────────────────────────────────────

const TEMPLATED_WORKLOADS = ['Deployment', 'StatefulSet', 'DaemonSet', 'ReplicaSet', 'ReplicationController', 'Job'];
export const WORKLOAD_KINDS = ['Pod', ...TEMPLATED_WORKLOADS, 'CronJob'];

const list = value => (Array.isArray(value) ? value.filter(v => v && typeof v === 'object') : []);

function podSpec(doc) {
  if (doc.kind === 'Pod') return doc.spec;
  if (doc.kind === 'CronJob') return doc.spec?.jobTemplate?.spec?.template?.spec;
  return doc.spec?.template?.spec;
}

const containersOf = spec => [...list(spec.containers), ...list(spec.initContainers), ...list(spec.ephemeralContainers)];
const names = containers => containers.map(c => `'${c.name ?? 'unnamed'}'`).join(', ');

function hasMutableTag(image) {
  if (typeof image !== 'string' || image.includes('@')) return false;
  const tag = /:([^:/]+)$/.exec(image)?.[1];
  return tag === undefined || tag === 'latest';
}

export function workloadHardeningIssues(doc) {
  const spec = podSpec(doc);
  if (!spec || typeof spec !== 'object') return null;
  const containers = containersOf(spec);
  const issues = [];
  const add = (check, severity, issue, remediation) => issues.push({ check, severity, issue, remediation, autoFixable: false });

  const privileged = containers.filter(c => c.securityContext?.privileged === true);
  if (privileged.length) {
    add('privileged-container', 'CRITICAL', `Privileged container ${names(privileged)} has full access to the host`,
      'Remove securityContext.privileged, and add only the Linux capabilities the container needs');
  }
  const shared = ['hostNetwork', 'hostPID', 'hostIPC'].filter(key => spec[key] === true);
  if (shared.length) {
    add('host-namespace', 'HIGH', `Pod shares the host's namespaces (${shared.join(', ')})`,
      `Remove ${shared.join(', ')} unless the workload is a node agent that needs it`);
  }
  // A container's own runAsUser overrides the pod's.
  const root = containers.filter(c => (c.securityContext?.runAsUser ?? spec.securityContext?.runAsUser) === 0);
  if (root.length) {
    add('run-as-root', 'HIGH', `Container ${names(root)} runs as root (runAsUser: 0)`,
      'Set runAsUser to a non-zero UID and runAsNonRoot: true');
  }
  const mutable = containers.filter(c => hasMutableTag(c.image));
  if (mutable.length) {
    add('mutable-image-tag', 'MEDIUM', `Container ${names(mutable)} uses an image without a fixed version (:latest or no tag)`,
      'Pin the image to a version tag or, better, a digest');
  }
  return issues;
}

const SECRET_NAME = /(PASSWORD|PASSWD|PASSPHRASE|SECRET|TOKEN|API_?KEY|ACCESS_?KEY|PRIVATE_?KEY|CREDENTIALS?)$/i;

export function plaintextSecretIssues(doc) {
  const spec = podSpec(doc);
  if (!spec || typeof spec !== 'object') return null;
  // Only the variable's name is reported. The value may be a live credential.
  const found = containersOf(spec).flatMap(c => list(c.env)
    .filter(e => SECRET_NAME.test(e.name ?? '') && e.value !== undefined && e.value !== null && e.value !== '' && !/^\$\([^)]+\)$/.test(e.value))
    .map(e => e.name));
  if (!found.length) return [];
  return [{
    check: 'plaintext-secret-env',
    severity: 'HIGH',
    issue: `Environment variable ${[...new Set(found)].join(', ')} holds a credential in plain text`,
    remediation: 'Move the value to a Secret or an external secret store, reference it with valueFrom.secretKeyRef, and rotate it',
    autoFixable: false,
  }];
}
