---
name: data-residency
description: Check where a cloud service stores and processes Japanese government data, and prepare the ISMAP disclosures on location and foreign law
---

# Data Location and Foreign Law

Checks where government data is stored, processed and reached from, and prepares the disclosures ISMAP asks for.

**The ISMAP registration rules contain no rule that data must stay in Japan.** They require the provider to disclose the risk that non-Japanese law leads to access or processing the customer did not intend, and to state the governing law and jurisdiction (section 3.4). Location limits come from the procuring body, through its security policy and the contract. Ask for them in writing.

## Usage

```bash
/ismap:data-residency
```

## Step 1: find the requirement

1. What does the tender or contract say about the location of data, backups and support staff?
2. Which classification of information will the body put in the service?
3. Does the body need to approve locations outside Japan, or be told about them?

Without a written requirement, report the locations and the foreign law risk. Do not report a location outside Japan as an ISMAP failure.

## Step 2: check the locations

| Provider | Regions in Japan |
|---|---|
| AWS | `ap-northeast-1` (Tokyo), `ap-northeast-3` (Osaka) |
| Azure | `japaneast`, `japanwest` |
| Google Cloud | `asia-northeast1` (Tokyo), `asia-northeast2` (Osaka) |

Check more than the primary region:

- replicas, backups, snapshots and disaster recovery sites
- logs, monitoring data, support tickets and telemetry
- services that have no region of their own, such as identity, DNS, content delivery and some AI services
- the places from which administrators and support staff connect
- subprocessors, and the cloud service this service is built on

`/aws-inspector:collect`, `/azure-inspector:collect` and `/gcp-inspector:collect` list resources by region. `/engineer:scan-iac` finds regions in infrastructure code.

## Step 3: prepare the disclosures

- Countries where data is stored, processed or reached from
- Laws of those countries that could compel access, and the provider's process for answering such requests
- Ownership and officers that could bring the provider under foreign law
- Governing law and court of jurisdiction in the terms of service
- Technical measures that limit the risk, such as customer-managed keys

## Output

A table of data types against locations, the written requirement it was checked against, the differences, and a draft of the disclosures for the application.
