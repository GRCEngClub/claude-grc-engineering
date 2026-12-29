---
name: data-residency
description: Verify that Protected B data is stored and processed in Canada across AWS, Azure and Google Cloud, and enforce it with organization policies
---

# Canadian Data Residency Verification

Checks where Protected B data is stored and processed, and helps to keep it in Canada.

## Usage

```bash
/pbmm:data-residency [aws|azure|gcp|all] [check|remediate]
```

## Arguments

- **Cloud provider** (optional): defaults to `all`
- **Mode** (optional): `check` (default) only reads. `remediate` proposes changes, and asks before running anything.

## The rule

- The CCCS Medium Cloud Control Profile restricts processing, storage and services to Canada, based on the government's direction on data residency (SA-9(5)).
- The Treasury Board policy asks departments to identify and evaluate facilities in Canada, or on government premises abroad, as a **principal delivery option** for Protected B, Protected C and classified information.
- The department decides on exceptions, and should document them. Without a documented exception, treat a location outside Canada as a gap.
- The Cyber Centre's assessment of a provider does not cover residency. Check it yourself.

Provinces, health bodies and companies have their own rules. Read the contract.

## Canadian regions

| Provider | Regions |
|---|---|
| AWS | `ca-central-1` (Montreal), `ca-west-1` (Calgary) |
| Azure | `canadacentral` (Toronto), `canadaeast` (Quebec City) |
| Google Cloud | `northamerica-northeast1` (Montreal), `northamerica-northeast2` (Toronto) |

A region in Canada does not mean that every service in it keeps data there. Check the provider's documentation for the service, above all for AI services, support tools, telemetry and global services.

## Check: AWS

Most AWS commands show one region at a time, so loop over all of them. An empty result for `ca-central-1` alone proves nothing, and neither does an empty result of a command that failed. The script prints `INCOMPLETE` for everything it could not read.

```bash
# Buckets. AWS reports "None" for us-east-1.
if buckets=$(aws s3api list-buckets --query 'Buckets[].Name' --output text); then
  for bucket in $(echo "$buckets"); do
    location=$(aws s3api get-bucket-location --bucket "$bucket" --query 'LocationConstraint' --output text) \
      || { echo "INCOMPLETE location of $bucket"; continue; }
    case "$location" in
      ca-central-1|ca-west-1) echo "OK         $bucket $location" ;;
      None)                   echo "CHECK      $bucket us-east-1" ;;
      *)                      echo "CHECK      $bucket $location" ;;
    esac
  done
else
  echo "INCOMPLETE list of buckets"
fi

# Instances, databases and snapshots outside Canada
check() {   # check <label> <region> <command...>
  local label="\$1" region="\$2" ids; shift 2
  ids=$("$@" --region "$region" --output text) || { echo "INCOMPLETE $label in $region"; return; }
  for id in $(echo "$ids"); do echo "CHECK      $label $id $region"; done
}
if regions=$(aws ec2 describe-regions --query 'Regions[].RegionName' --output text); then
  for region in $(echo "$regions"); do
    case "$region" in ca-central-1|ca-west-1) continue ;; esac
    check instance "$region" aws ec2 describe-instances --query 'Reservations[].Instances[].InstanceId'
    check database "$region" aws rds describe-db-instances --query 'DBInstances[].DBInstanceIdentifier'
    check snapshot "$region" aws ec2 describe-snapshots --owner-ids self --query 'Snapshots[].SnapshotId'
  done
else
  echo "INCOMPLETE list of regions: nothing outside Canada was checked"
fi
```

Also check S3 replication rules, AWS Backup copy rules, DynamoDB global tables and CloudFront distributions.

## Check: Azure

```bash
# Resources outside Canada. "global" resources need a look at where they keep data.
az resource list \
  --query "[?location!='canadacentral' && location!='canadaeast'].{Name:name,Location:location,Type:type}" \
  --output table

# Storage accounts that replicate, and where to
az storage account list \
  --query '[].{Name:name,Primary:primaryLocation,Secondary:secondaryLocation,Sku:sku.name}' --output table
```

Repeat this for each subscription. `canadacentral` and `canadaeast` are paired, so geo-redundant storage stays in Canada.

## Check: Google Cloud

```bash
gcloud storage buckets list --format='table(name,location,locationType)'
gcloud compute instances list --format='table(name,zone,status)'
gcloud sql instances list --format='table(name,region)'
```

Repeat this for each project. `NORTHAMERICA-NORTHEAST1` and `NORTHAMERICA-NORTHEAST2` are in Canada. The multi-region `US` and the dual-region `NAM4` are not.

## Content delivery networks

CloudFront, Azure Front Door and Google Cloud CDN **cannot be limited to edge locations in Canada**. A CloudFront price class narrows the set, but the smallest one still includes the United States and Europe. Geographic restriction controls who can read content, not where it is cached.

So keep Protected B content off a global network. Serve it from the Canadian region, and use the network for public files only. Switching caching off is not enough: requests and responses still pass through edge locations outside Canada.

## Enforce: AWS

This service control policy denies regional requests outside Canada. The `NotAction` list keeps global services working, because they run in `us-east-1`. Without it, the policy blocks IAM, billing and support. Extend the list with the global services in use, and test on one account before attaching it widely.

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Sid": "DenyOutsideCanada",
    "Effect": "Deny",
    "NotAction": [
      "iam:*", "organizations:*", "account:*", "sts:*", "support:*",
      "route53:*", "cloudfront:*", "globalaccelerator:*", "waf:*", "shield:*",
      "budgets:*", "ce:*", "health:*", "trustedadvisor:*"
    ],
    "Resource": "*",
    "Condition": {
      "StringNotEquals": {
        "aws:RequestedRegion": ["ca-central-1", "ca-west-1"]
      }
    }
  }]
}
```

AWS Control Tower has a ready-made region deny control that AWS keeps up to date. Prefer it if Control Tower is in use. A service control policy does not apply to the management account.

**The policy does not cover content delivery.** `cloudfront:*` and `globalaccelerator:*` are exempt because these services are managed outside the Canadian regions. Anyone with those permissions can still put Protected B content on a global network. If the services are not in use, take them off the list. If they are, limit who can create or change a distribution, approve each one, and review the origins regularly.

## Enforce: Azure

Assign the built-in policy definitions **Allowed locations** and **Allowed locations for resource groups** with `canadacentral` and `canadaeast`. The first one leaves out resources with the location `global`, which a home-made rule often blocks by mistake.

## Enforce: Google Cloud

```yaml
name: organizations/ORGANIZATION_ID/policies/gcp.resourceLocations
spec:
  rules:
    - values:
        allowedValues:
          - in:northamerica-northeast1-locations
          - in:northamerica-northeast2-locations
```

The constraint applies to new resources. Existing ones stay where they are. For federal workloads, look at Assured Workloads, which has a control package for Canada.

## Moving data back to Canada

1. List what is outside Canada, and find out why. Some of it may be public, or covered by an exception.
2. Create the new resource in a Canadian region, with encryption and access rules in place first.
3. Copy the data, then compare counts and checksums.
4. Switch applications over, and watch for reads from the old location.
5. **Before deleting the source, get the owner's approval**, and include versions, replicas, snapshots and backups.
6. Record the dates, and tell the department if Protected B data was outside Canada without an exception. That may be an incident.

## Evidence to keep

- Results with date, account and region coverage
- The enforcement policies and where they are attached
- Documented exceptions, with who approved them
- For global services and support access, the provider's statement on location

## Output

A table of resources outside Canada with the data in them, the owner, a proposed action, and the checks that could not be completed.
