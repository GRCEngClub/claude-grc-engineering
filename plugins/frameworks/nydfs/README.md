# nydfs: New York 23 NYCRR Part 500

Reference-depth framework plugin for the cybersecurity regulation of the New York State Department of Financial Services (DFS), as amended on November 1, 2023. Install and run:

```bash
/plugin install nydfs@grc-engineering-suite
/nydfs:assess                # who is covered, exemptions, Class A, readiness by section
/nydfs:evidence-checklist    # evidence by section
/nydfs:certification         # the annual filing, due April 15
/nydfs:ciso-requirements     # CISO and senior governing body
/nydfs:pentest-plan          # testing under 500.5
```

## Status: Reference

`/engineer:gap-assessment "NYDFS"` maps connector findings through the SCF crosswalk. The skills add what a crosswalk cannot: scope, exemptions, notices to DFS and the annual filing.

### Level up to Full

Full depth adds framework-native workflow commands, for example a draft Acknowledgment of Noncompliance from an evidence file, or a decision record for the 72-hour incident notice. See the [Framework Plugin Guide](../../../docs/FRAMEWORK-PLUGIN-GUIDE.md).

## Metadata

| Key | Value |
|---|---|
| SCF framework ID | `usa-state-ny-dfs-23-nycrr500-2023-amd2` |
| Region | Americas |
| Country | US |
| Depth | Reference |
| Regulator | New York State Department of Financial Services |

## References

- [DFS Cybersecurity Resource Center](https://www.dfs.ny.gov/cybersecurity)
- [23 NYCRR Part 500](https://www.dfs.ny.gov/cybersecurity/23-NYCRR-Part-500)
