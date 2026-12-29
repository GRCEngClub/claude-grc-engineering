---
name: scope
description: Determine whether the Swiss Federal Act on Data Protection applies, in which role, and which conditional duties are triggered
---

# Swiss FADP Scope

Decides whether the Swiss Federal Act on Data Protection (FADP, SR 235.1) applies to an organization, in which role, and which of its conditional duties are switched on. Several FADP duties depend on size, scale or risk, so scoping decides most of the work.

This is compliance engineering support, not legal advice. Article numbers refer to the FADP; "DPO" with an article number means the Data Protection Ordinance (SR 235.11).

## Usage

```bash
/ch-fadp:scope
```

## What this produces

- **Applicability verdict**: in scope, out of scope, or in scope for named activities only, with the article that decides it
- **Role per activity**: controller, processor, or federal body
- **Conditional duties table**: each duty below, triggered or not, with the fact that decides it
- **Transfer list**: every country personal data goes to, including remote access from abroad
- **Next steps**: `/ch-fadp:evidence-checklist`, then `/ch-fadp:assess`

## Step 1: does the act apply?

1. **Is personal data of natural persons processed?** Any information relating to an identified or identifiable natural person counts (Art. 5 let. a). Data about companies is outside the act since 1 September 2023 (Art. 2 para. 1).
2. **Who processes it?** The act covers private persons and federal bodies (Art. 2 para. 1). Cantonal and communal authorities fall under cantonal data protection law instead.
3. **Does it have an effect in Switzerland?** That is the territorial test, even when the processing starts abroad (Art. 3 para. 1). There is no establishment test to pass first.
4. **Does an exclusion apply?** Art. 2 para. 2 excludes processing by a natural person exclusively for personal use, by the Federal Assembly and parliamentary committees in their deliberations, and by institutions with immunity from jurisdiction in Switzerland. Court proceedings follow procedural law (Art. 2 para. 3).

There is no exclusion for small companies, for business contacts, or for low-risk professional use. Size matters only for the record of processing, below.

## Step 2: which role?

- **Controller**: decides on the purpose and the means of the processing, alone or with others.
- **Processor**: processes on behalf of the controller. Processors have direct duties: data security (Art. 8), a record of processing (Art. 12), reporting breaches to the controller (Art. 24 para. 3), and prior approval before using sub-processors (Art. 9 para. 3).
- **Federal body**: needs a statutory basis and has stricter duties (Arts. 33 to 42), including a mandatory data protection officer (DPO Art. 25). This plugin is written for private controllers and processors.

## Step 3: which conditional duties are triggered?

| Duty | Triggered when | Not triggered when |
|---|---|---|
| Record of processing (Art. 12) | Default for controllers and processors | A private organization with fewer than 250 employees on 1 January, or a natural person, **and** no large volume of sensitive data, **and** no high-risk profiling (DPO Art. 24). Federal bodies always keep a record |
| Impact assessment (Art. 22) | Processing is likely to result in a high risk, in particular large-scale processing of sensitive data or large-scale systematic monitoring of public areas | The processing is required by law, or a certified system or a qualifying code of conduct is used (Art. 22 paras. 4 and 5) |
| Consulting the FDPIC (Art. 23) | The impact assessment still shows a high risk after the planned measures | A data protection officer who meets Art. 10 para. 3 was consulted |
| Logging (DPO Art. 4) | Large volume of sensitive data processed by automated means, or high-risk profiling, where preventive measures cannot guarantee data protection | Neither applies |
| Processing regulations (DPO Art. 5) | Large volume of sensitive data by automated means, or high-risk profiling | Neither applies |
| Representative in Switzerland (Art. 14) | Private controller abroad, and **all four**: offering goods or services to, or monitoring, people in Switzerland; on a large scale; regularly; with a high risk | Any one of the four is missing |
| Automated decision notice (Art. 21) | A decision based exclusively on automated processing has a legal consequence or a considerable adverse effect | It relates directly to a contract and the request is granted, or the person explicitly consented |
| Explicit consent (Art. 6 para. 7) | Consent is needed **and** it covers sensitive data or high-risk profiling | Consent is not what justifies the processing |
| Transfer mechanism (Arts. 16 and 17) | The country is not listed in DPO Annex 1, or the listing does not cover the recipient. The United States is listed for certified organizations only | The listing covers the country **and** the recipient |

## Questions to ask

Ask only what is needed to fill in the table:

1. Where is the organization established, and does any processing affect people in Switzerland?
2. Which processing does it do for its own purposes, and which on behalf of customers?
3. How many employees did it have on 1 January?
4. Does it process sensitive data (Art. 5 let. c)? How many people does that concern?
5. Does it profile people, and does that combine data into an assessment of essential aspects of someone's personality (Art. 5 let. g)?
6. Are any decisions about people made without a human?
7. Which countries receive or can access the data, including support staff, cloud regions and sub-processors?
8. For recipients in the United States: is the company certified under the Swiss-US Data Privacy Framework? DPO Annex 1 lists the United States only for certified organizations.
9. Does the GDPR apply to the same processing? If so, record which processing is covered by both.

## Rules of thumb

- **Sensitive data is broader than GDPR Article 9.** It also covers the private sphere, administrative and criminal proceedings and sanctions, and social assistance measures. Financial data is not on the list.
- **Remote access is disclosure.** Making data accessible counts as disclosure (Art. 5 let. e), so a support team abroad is a cross-border disclosure even when the data stays on Swiss servers.
- **Write down why a duty is not triggered.** The 250-employee exemption is checked again every 1 January and is lost as soon as large-scale sensitive data or high-risk profiling starts.

Return the verdict, the roles, the filled-in table and the next command. Do not ask the user to read the act.
