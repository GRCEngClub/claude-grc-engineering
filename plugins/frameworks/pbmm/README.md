# pbmm: Canadian Protected B, Medium Integrity, Medium Availability

Reference-depth framework plugin for cloud systems that handle Government of Canada information up to Protected B. Install and run:

```bash
/plugin install pbmm@grc-engineering-suite
/pbmm:profile-select        # security category and control profile
/pbmm:evidence-checklist    # evidence by control family
/pbmm:assess                # readiness or gap analysis
/pbmm:cccs-guidance         # how the Cyber Centre assesses cloud providers
/pbmm:data-residency        # locations in AWS, Azure and Google Cloud
```

## Status: Reference

SCF publishes no crosswalk for the Canadian profiles, so the gap assessment uses NIST SP 800-53 as a proxy. Values such as retention periods come from the CCCS Medium Cloud Control Profile (ITSP.50.103, Annex B).

### Level up to Full

Full depth adds framework-native workflow commands, for example a split of the 353 profile entries between provider and client, or a draft security plan. See the [Framework Plugin Guide](../../../docs/FRAMEWORK-PLUGIN-GUIDE.md).

## Metadata

| Key | Value |
|---|---|
| SCF framework ID | None; NIST SP 800-53 is the proxy |
| Region | Americas |
| Country | CA |
| Depth | Reference |
| Assessed by | Canadian Centre for Cyber Security (cloud providers) |
| Authorized by | The department that owns the system |

## References

- [Canadian Centre for Cyber Security](https://www.cyber.gc.ca)
- [ITSP.10.033 catalogue](https://www.cyber.gc.ca/en/guidance/cyber-security-privacy-risk-management/itsp10033)
- [ITSM.50.100 assessment process](https://www.cyber.gc.ca/en/guidance/cloud-service-provider-information-technology-security-assessment-process-itsm50100)
