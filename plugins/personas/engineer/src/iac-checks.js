// Checks used by scan-iac that work on parsed configuration rather than on text.
// Each returns an array of issues; an empty array means the check ran and passed.
// `null` means the resource could not be checked, which is not the same as a pass.

const ANYWHERE = ['0.0.0.0/0', '::/0'];
const ADMIN_PORTS = [
  { port: 22, check: 'open-ssh', label: 'SSH' },
  { port: 3389, check: 'open-rdp', label: 'RDP' },
];

// ── Network exposure ────────────────────────────────────────────────────────

const unquote = value => (/^"[^"$]*"$/.test(value ?? '') ? value.slice(1, -1) : null);
const quotedStrings = value => [...String(value ?? '').matchAll(/"([^"]*)"/g)].map(m => m[1]);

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

// rules: [{ open, carriesTcp, ranges }]; ranges is null when the ports are set
// by an expression, and [[0, 65535]] when the rule covers every port.
function exposureIssues(rules, what) {
  const issues = new Map();
  const add = issue => issues.set(issue.check, issue);
  for (const { open, carriesTcp, ranges } of rules) {
    if (!open || !carriesTcp) continue;
    if (ranges === null || ranges.some(r => r === null)) {
      add({
        check: 'open-ingress-unresolved',
        severity: 'MEDIUM',
        issue: `${what} allows traffic from the internet on ports this scanner cannot resolve`,
        remediation: 'Confirm the ports do not include SSH, RDP or other administrative services',
        autoFixable: false,
      });
      continue;
    }
    if (ranges.some(([low, high]) => low <= 0 && high >= 65535)) {
      add({
        check: 'open-all-ports',
        severity: 'CRITICAL',
        issue: `${what} allows all ports from the internet`,
        remediation: 'Apply least privilege: open only the ports the service needs',
        autoFixable: false,
      });
      continue;
    }
    for (const { port, check, label } of ADMIN_PORTS) {
      if (!ranges.some(([low, high]) => low <= port && port <= high)) continue;
      add({
        check,
        severity: 'CRITICAL',
        issue: `${what} allows unrestricted ${label} access (0.0.0.0/0:${port})`,
        remediation: `Restrict ${label} to specific IP ranges or remove rule entirely`,
        autoFixable: false,
      });
    }
  }
  // The all-ports finding already covers SSH and RDP.
  if (issues.has('open-all-ports')) for (const { check } of ADMIN_PORTS) issues.delete(check);
  return [...issues.values()];
}

function awsRule({ cidrs, protocol, from, to }) {
  const name = unquote(protocol);
  const all = name === '-1' || name === 'all' || protocol === '-1';
  return {
    open: quotedStrings(cidrs).some(c => ANYWHERE.includes(c)),
    carriesTcp: all || name === null || name === 'tcp' || name === '6',
    ranges: all ? [[0, 65535]] : [portRange(from, to)],
  };
}

export const NETWORK_RESOURCES = {
  aws_security_group(own) {
    // `ingress = [...]` is the attribute form; its objects are not parsed here.
    if (own.attribute('ingress') !== null && !own.hasBlock('ingress')) return null;
    return exposureIssues(own.blocks('ingress').map(b => awsRule({
      cidrs: `${b.cidr_blocks ?? ''} ${b.ipv6_cidr_blocks ?? ''}`, protocol: b.protocol, from: b.from_port, to: b.to_port,
    })), 'Security group');
  },
  aws_security_group_rule(own) {
    if (unquote(own.attribute('type')) !== 'ingress') return [];
    return exposureIssues([awsRule({
      cidrs: `${own.attribute('cidr_blocks') ?? ''} ${own.attribute('ipv6_cidr_blocks') ?? ''}`,
      protocol: own.attribute('protocol'), from: own.attribute('from_port'), to: own.attribute('to_port'),
    })], 'Security group rule');
  },
  aws_vpc_security_group_ingress_rule(own) {
    return exposureIssues([awsRule({
      cidrs: `${own.attribute('cidr_ipv4') ?? ''} ${own.attribute('cidr_ipv6') ?? ''}`,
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
    if (unquote(own.attribute('direction')) === 'EGRESS' || own.attribute('disabled') === 'true') return [];
    const open = quotedStrings(own.attribute('source_ranges')).some(c => ANYWHERE.includes(c));
    return exposureIssues(own.blocks('allow').map(b => {
      const protocol = unquote(b.protocol);
      const ports = b.ports === undefined ? null : quotedStrings(b.ports);
      return {
        open,
        carriesTcp: protocol === null || ['tcp', 'all', '6'].includes(protocol),
        // No `ports` means every port of the protocol.
        ranges: ports === null ? [[0, 65535]] : ports.length ? ports.map(parsePortSpec) : null,
      };
    }), 'Firewall rule');
  },
};

function azureRule(attribute) {
  const sources = quotedStrings(`${attribute('source_address_prefix') ?? ''} ${attribute('source_address_prefixes') ?? ''}`);
  const portText = `${attribute('destination_port_range') ?? ''} ${attribute('destination_port_ranges') ?? ''}`;
  const ports = quotedStrings(portText);
  const inboundAllow = unquote(attribute('direction')) !== 'Outbound' && unquote(attribute('access')) !== 'Deny';
  const protocol = unquote(attribute('protocol'));
  return {
    open: inboundAllow && sources.some(s => [...ANYWHERE, '*', 'Internet', 'Any'].includes(s)),
    carriesTcp: protocol === null || ['tcp', '*'].includes(protocol.toLowerCase()),
    ranges: ports.length ? ports.map(parsePortSpec) : null,
  };
}

// ── IAM ─────────────────────────────────────────────────────────────────────

export const IAM_POLICY_RESOURCES = ['aws_iam_policy', 'aws_iam_role_policy', 'aws_iam_user_policy', 'aws_iam_group_policy'];

export function iamPolicyIssues(body) {
  // A policy taken from a data source, a file or a variable is not in this text.
  if (!/\bEffect"?\s*[:=]/.test(body)) return null;
  if (!/\bEffect"?\s*[:=]\s*"Allow"/.test(body) || !body.includes('"*"')) return [];
  return [{
    check: 'wildcard-policy',
    severity: 'HIGH',
    issue: 'IAM policy allows full access to all resources (*)',
    remediation: 'Apply least privilege principle - restrict to specific resources',
    autoFixable: false,
  }];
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
