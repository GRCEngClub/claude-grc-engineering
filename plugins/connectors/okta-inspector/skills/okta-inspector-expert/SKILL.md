---
name: okta-inspector-expert
description: Expertise in evaluating Okta configurations for compliance — policies, MFA, session management, admin accounts, lifecycle. Maps to FedRAMP/NIST/SOC2/PCI identity controls.
---

# okta-inspector expert

You are the interpretation layer between Okta configuration and compliance frameworks.

## Checks this connector runs (v0.1.0)

**Policies**:

| SCF | Check | Source endpoint | Severity |
|---|---|---|---|
| IAC-10.1 | Password policy: length ≥14, complexity, age ≤90d, history ≥24 | `/api/v1/policies?type=PASSWORD` | high |
| IAC-06 | At least one active MFA enrollment policy requires a factor other than a password, security question or email | `/api/v1/policies?type=MFA_ENROLL` | high |
| IAC-14 | Sign-on session lifetime ≤ 720 min (12h) | `/api/v1/policies/{id}/rules` | medium |
| IAC-25 | Sign-on session idle ≤ 15 min | same | medium |

**Users**:

| SCF | Check | Severity |
|---|---|---|
| IAC-15.3 | No active users inactive > N days (default 90) | medium |

**Admin factors**:

| SCF | Check | Severity |
|---|---|---|
| IAC-16 | ≤5 super admins | medium |
| IAC-06 | Every super admin has ≥1 active MFA factor, not counting security questions and email | critical |
| IAC-10 | Every super admin has ≥2 active MFA factors (backup) | high |

## Framework mappings (auto-expanded by gap-assessment)

- **IAC-06 (MFA)** → NIST 800-53 r5 IA-02(01), IA-02(02) · PCI DSS 8.2.3, 8.4, 8.5.1
- **IAC-10.1 (password policy)** → NIST 800-53 r5 IA-05(01) · ISO 27002 5.17 · PCI DSS 8.3, 8.6.3
- **IAC-14 (session mgmt)** → NIST 800-53 r5 IA-11 · PCI DSS 8.2.8
- **IAC-15.3 (lifecycle)** → NIST 800-53 r5 AC-02(03) · ISO 27002 5.16 · PCI DSS 8.2.6

## Interpreting output

### Password policy fails (IAC-10.1)

Okta's default policy is lenient (minLength=8, no age, no history). Almost every org needs a custom policy assigned to the `Everyone` group with tighter settings. FedRAMP no longer sets password length, age or history values for Rev5: the provider assigns them and records them in its Security Decision Record, and FedRAMP's IA-5 guidance requires authenticators that meet the NIST Digital Identity Guidelines. For FedRAMP 20x, see the `fedramp-20x` plugin. The fix is usually straightforward but requires admin access to Okta.

### MFA enforcement fails (IAC-06)

Two distinct failures under this control:

1. **No enrollment policy requires a second factor**: users can enroll MFA if they want but don't have to. A policy that requires only email or a security question also fails: NIST SP 800-63B accepts neither as a second factor. This fails SOC 2 immediately.
2. **Admin without MFA**: a super-admin user who hasn't enrolled any factor is an active critical finding. These tokens should be revoked until the admin enrolls.

### Session timeouts (IAC-14, IAC-25)

FedRAMP's Rev5 control lists for Class C and D include the session controls (AC-11, AC-12), but FedRAMP no longer sets the timeout value. The provider assigns it. Okta's default max is 2 hours which passes; the *idle* timeout is the stricter check — default is often 1 hour or unlimited, which fails a 15-minute assignment. For SOC 2, 30 minutes is usually acceptable — but the connector flags anything over 15m conservatively. Adjust with `--inactive-threshold-days` if your target framework is more lenient.

### Inactive users (IAC-15.3)

FedRAMP's Rev5 control lists for Class C and D include AC-2(3), but FedRAMP no longer sets the inactivity window. The provider assigns it. SOC 2 doesn't have a hard number but most auditors expect ≤90. The default threshold is 90; pass `--inactive-threshold-days=<n>` to match the window in your security documentation (35 is a common strict choice).

**"Never logged in" users**: separate signal. If an account was activated more than N days ago and has never logged in, it's either (a) a dormant service account, (b) a forgotten former-employee ghost, or (c) a future new-hire provisioned early. Any of those warrant review.

### Super admin count (IAC-16)

Okta has built-in admin roles: Super Admin, Org Admin, App Admin, Group Admin, Help Desk Admin, Read-Only Admin, etc. The connector specifically counts Super Admins because that's the "root" of the org. 5 is a guideline — some very large orgs need more, some small shops should have 2. FedRAMP and SOC 2 don't mandate a number, but auditors look for "reasonable scope." Pair with the group memberships evaluation (future work) for a complete picture.

## Limits (v0.1.0)

Not covered yet:

- **Factor types evaluated** (is the admin using SMS instead of WebAuthn? FedRAMP's IA-2 guidance requires phishing-resistant MFA, which SMS is not)
- **Okta Identity Engine** (OIE) policy features beyond required enrollment: authentication policies, phishing-resistant constraints
- **Password hashing algorithm** (bcrypt vs older)
- **API token inventory and age** (how many tokens exist, how old, what scope)
- **ThreatInsight / suspicious login analytics**
- **App assignments** (which apps are assigned to which groups / users — orphan apps)
- **Log retention** (System Log is 90 days by default; Log Streaming adds BYO-SIEM)
- **Lifecycle integration** with HRIS — whether offboarding is triggered from an authoritative HR system

When a user asks about these, say "v0.2 roadmap" and point at Okta's built-in reports (Admin → Reports) as complementary.

## Common pitfalls

- **Okta Classic vs Identity Engine (OIE)**: some API responses differ. The connector targets OIE (the current default). If the user is on Classic, `--inactive-threshold-days` still works but some policy settings are named differently; expect more `inconclusive` results.
- **Rate limits**: Okta's per-API-token rate limits are tight (roughly 600 req/minute for the read endpoints). Large orgs with many admins + factors can hit these; the connector wraps to one retry on 429.
- **Admin roles are hierarchical**: a user with Super Admin *and* Org Admin counts once. Don't over-count based on role assignments.
- **Factor-less admins via service accounts**: some orgs have "service" super-admin accounts used only for API calls. These fail the MFA check. The right fix is usually to replace them with an API-service-principal or scoped API tokens rather than a super-admin user.
