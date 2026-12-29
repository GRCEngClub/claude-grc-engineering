---
name: collect-evidence
description: Generate a script that collects audit evidence from AWS, Azure, Google Cloud or Kubernetes for a control, a FedRAMP control list or a framework
---

# Collect Evidence

Generates a bash script that collects point-in-time audit evidence with the cloud provider's CLI. The user reviews and runs the script. This skill does not run it.

## Arguments

- Argument 1 - What to collect evidence for (required, see below)
- Argument 2 - Cloud provider: `aws` (default), `azure`, `gcp` or `kubernetes`

| What to collect evidence for | Argument 1 |
|---|---|
| A NIST 800-53 control | `AC-2`, `"IA-2(1)"` (quote the parentheses) |
| A FedRAMP 20x Key Security Indicator | `KSI-IAM-APM` |
| A whole FedRAMP Rev5 control list | `fedramp-low`, `fedramp-moderate`, `fedramp-high` |
| A whole framework | `itar`, `ear`, `irap`, `ismap`, `pbmm` |
| One control of those frameworks | `EAR-3`, `IRAP-ISM-2`, `PBMM-SC-1` |
| Anything else | A description in quotes, such as `"MFA for all root users"` |

Prefer a control ID when the user names one. A description picks the closest of a few built-in topics, such as MFA, storage encryption, audit logging, keys, network rules and access rights. The output names the topic. Check that it is what the user meant. When none fits, the error lists the topics.

## Instructions

1. Run the collect-evidence script:

   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/scripts/collect-evidence.js" $ARGUMENTS
   ```

   It writes the evidence script to the current directory. An error names the providers that have commands for the control.

2. If the output lists variables, ask the user for the values. They are names only the user knows, such as the bucket that holds training records. Checks that need a missing value are skipped, and the report says so.

3. Tell the user to sign in with a read-only identity, review the script and run it, for example `bash evidence_1700000000000.sh > evidence_report.txt`.

4. Read the report with the user. See the next section.

## Reading the report

The script finds the resources itself and runs each command for every one of them. Each check ends in one of these states:

| State | Meaning |
|---|---|
| Output | The command ran. Compare the output with the `Look for` line. The script does not decide whether the control is met. |
| `NONE FOUND` | The command ran and there was nothing to return, or no resource to check |
| `NOT CONFIGURED` | The cloud answered that the setting or feature is absent, for example a bucket without a policy |
| `INCOMPLETE` | A command failed, for example for lack of permission, or read only part of a list. This is not evidence. Fix the cause and run the script again |
| `SKIPPED` | The check needs a variable that is not set. Its evidence is missing from the report |
| `BY HAND` | No command can read this evidence. The line says where to get it |

The script exits with status 1 when any check is incomplete, and with 2 when it could not start. Status 0 does not mean that the evidence is complete: also look for `SKIPPED` and `BY HAND`.

- **Scope.** A run covers one AWS account and Region, one Azure subscription, one Google Cloud project or one Kubernetes context. The top of the report names it. Run the script again for each other one in scope.
- **Microsoft Entra ID.** Some Azure checks call Microsoft Graph through `az rest`, and the usual `az login` token does not have every permission they need. Depending on the check that is `Policy.Read.All`, `AuditLog.Read.All`, `AttackSimulation.Read.All`, `Agreement.Read.All`, `EntitlementManagement.Read.All` or `IdentityProvider.Read.All`. Such a check is `INCOMPLETE` until you sign in with an application that has the permission.
- **Result limit.** Checks of findings, events and object tags show only the first few results. Those say `Result limit` with the number, so do not read them as a complete list.
- **Confidential.** The report holds names, policies and network rules of the environment. Keep it where you keep other audit evidence, not in a public repository.
- **Controls without commands.** The script for a control list names the controls it has no commands for. Collect that evidence another way.
- The commands are this toolkit's starting points. FedRAMP and the other frameworks do not prescribe them.

## Examples

```bash
# Evidence for NIST 800-53 AC-2 in AWS
/engineer:collect-evidence AC-2 aws

# Every FedRAMP Rev5 Class C control the toolkit has Azure commands for
/engineer:collect-evidence fedramp-moderate azure

# Collect AWS MFA evidence for SOC 2
/engineer:collect-evidence "MFA for all root users" aws

# Collect PCI-DSS Requirement 8.4.2 evidence (MFA for CDE access)
/engineer:collect-evidence "MFA for cardholder data environment access" aws

# Collect Azure access control evidence
/engineer:collect-evidence "Role-based access controls" azure

# Collect Kubernetes RBAC evidence
/engineer:collect-evidence "RBAC roles configured" kubernetes
```
