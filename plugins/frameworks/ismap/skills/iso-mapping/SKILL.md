---
name: iso-mapping
description: Map ISMAP controls to ISO/IEC 27001 and 27017, in both the 2013 and the 2022 numbering, and show what an ISO implementation leaves open
---

# ISO Standard Mapping

Maps ISMAP requirements to ISO 27001 Annex A and ISO 27017 cloud controls, and shows what remains to be done after an ISO implementation. ISMAP also draws on ISO/IEC 27014 for governance, on the Japanese government's common security standards, and on NIST SP 800-53, so an ISO mapping alone never covers everything.

## ISO 27001 Annex A

ISMAP's control criteria in force today follow ISO/IEC 27001:2013 (JIS Q 27001:2014) numbering. ISMAP has published a draft revision that adopts JIS Q 27001:2023 (ISO/IEC 27001:2022) and JIS Q 27002:2024; the schedule of September 2026 plans it for May 2027, with a transition period still to be decided ([ISMAP管理基準改定案](https://www.ismap.go.jp/csm?id=kb_article_view&sysparm_article=KB0012199)). ISO 27001 certificates themselves are now issued only against the 2022 edition, because the 2013 transition period ended on October 31, 2025.

- **Current ISMAP criteria (2013 structure):** the control criteria follow the ISO/IEC 27001:2013 Annex A numbering (A.5 to A.18) and add ISMAP's own items: cloud-specific control objectives with a `.P` suffix (for example `9.5.1.P`) and detailed controls marked `.B` or `.PB`, which are to be implemented in principle. Scope an assessment from the ISMAP control criteria document itself; the 114-control ISO count leaves these ISMAP items out.
- **ISO/IEC 27001:2022:** 93 controls in four themes: organizational (A.5), people (A.6), physical (A.7), and technological (A.8).

When mapping, give both IDs so the result works with today's ISMAP criteria and with a 2022 ISO certificate. For example, 2013 A.9.2.1 (user registration) is 2022 A.5.16 (identity management), A.10.1.1 (cryptographic controls) is A.8.24 (use of cryptography), and A.12.4.1 (event logging) is A.8.15 (logging). ISO/IEC 27002:2022 Annex B has the full correspondence table.

## ISO 27017:2015

Cloud-specific controls with CLD prefix for cloud service providers and customers.

## ISO 27018:2019

Privacy controls for protection of Personally Identifiable Information (PII) in public clouds. ISMAP is not based on this standard, but the evidence is useful for the controls on personal data (chapter 18).

## Examples

```bash
/ismap:iso-mapping
```
