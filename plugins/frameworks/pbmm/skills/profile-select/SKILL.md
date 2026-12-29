---
name: profile-select
description: Determine the security category of information under Government of Canada rules, and the control profile that follows
---

# Security Category and Profile Selection

Helps to categorize information by the injury that a compromise could cause, and to choose the control profile. The business owner in the department makes the decision; this skill prepares it.

## Usage

```bash
/pbmm:profile-select [description of the information]
```

## Arguments

- **Description** (optional): the information and the business activity, for example "benefit applications with income data"

## Two different scales

**Protected** information concerns injury to people, organizations and other non-national interests. **Classified** information concerns injury to the national interest. They are separate scales: Protected C is not a step toward Secret.

| Category | Injury if disclosed | Typical examples |
|---|---|---|
| Unclassified | None expected | Published reports |
| Protected A | Limited or moderate injury to a person or organization | Home address, date of birth, an exact salary figure |
| Protected B | Serious injury | Medical records, tax and income data, benefit files, business information of real value |
| Protected C | Extremely grave injury, such as loss of life | Identity of a police informant or a protected witness |
| Confidential, Secret, Top Secret | Injury, serious injury or exceptionally grave injury to the national interest | Outside this plugin |

Integrity and availability are rated separately, as low, medium or high. **PBMM means Protected B with medium integrity and medium availability.** Information can be Protected B and need high availability, and then PBMM is not enough.

## Questions

1. Who would be harmed if the information was disclosed, and how badly? Consider the whole collection: many Protected A records together can cause serious injury.
2. What happens if it is wrong, or was changed without anyone noticing?
3. What happens if the service is down for an hour, a day, a week?
4. Does it concern the national interest? Then use the classified scale and talk to the department's security officer.
5. Has the department already categorized it? A contract normally states this in its security requirements checklist. Use that.

## From category to profile

| Result | Profile |
|---|---|
| Up to Protected B, medium integrity, medium availability, in a public cloud | CCCS Medium Cloud Control Profile (ITSP.50.103, Annex B) |
| The same, outside the cloud or for the department's own tailoring | Medium impact profile (ITSP.10.033-01) |
| Protected A or unclassified, low integrity and availability, as **SaaS** | CCCS Low Cloud Control Profile. The Cyber Centre intends it for SaaS providers only ([ITSP.10.038](https://www.cyber.gc.ca/en/guidance/cyber-security-privacy-risk-management/security-privacy-controls-assessor-body-knowledge-itsp10038), section 6.3.1) |
| The same on IaaS or PaaS | Not the Low profile. Agree on the profile with the department; the CCCS Medium Cloud Control Profile has no such limit |
| High integrity, high availability, a high-value Protected B asset, or Protected C | Needs more than PBMM. Agree on the profile with the department and the Cyber Centre |

## Notes

- **These categories are for the Government of Canada.** Provinces, hospitals, banks and private companies have their own schemes. Health records held by a hospital are not automatically Protected B, unless a contract or the province says so. A company can use the medium profile voluntarily.
- **Personal information is not always Protected B.** A name and business address may be Protected A or less. The injury decides.
- **Do not categorize upward to be safe.** A category that is too high costs money and makes people ignore the marking.

## Output

- Proposed category for confidentiality, integrity and availability, with the injury behind each rating
- The profile that follows, and the points that go beyond it
- Open questions for the business owner
- Next step: `/pbmm:assess` or `/pbmm:evidence-checklist`

## References

- [Directive on Security Management](https://www.tbs-sct.canada.ca/pol/doc-eng.aspx?id=32611), Treasury Board of Canada Secretariat, with the standard on security categorization
- ITSP.50.103, Guidance on the Security Categorization of Cloud-Based Services
