# README video

The video at the top of the repository README, kept as source so it can be re-rendered when it goes stale.

- `index.html` is the whole video. Every frame is a pure function of time, so it renders the same way every run.
- `render.mjs` steps a headless Chrome through the page and pipes the frames to ffmpeg. It uses Node built-ins only.
- `audio.mjs` synthesizes the soundtrack: the music and every effect, with no samples. Its timing comes from `window.cues()` in the page, so moving something in the picture moves its sound too.
- `fonts/` holds Inter and JetBrains Mono, both under the SIL Open Font License, with their license files.
- `club-logo.jpeg` is the GRC Engineering Club logo from grcengclub.com, shown on the last frame.

## Preview

Open `index.html` in a browser. Space pauses, the arrow keys scrub (hold Shift for one-second steps), and `?t=12.5` opens on one frame.

## Render

Needs Chrome or Chromium and ffmpeg. Set `CHROME_PATH` if Chrome is not found.

```bash
node tools/readme-video/render.mjs --out=readme-video.mp4          # 1920x1080, 60 fps, with sound
node tools/readme-video/render.mjs --still=24.9 --out=frame.png    # one frame
```

A full render takes a while. `--from` and `--to` render a section without sound, so two halves can run side by side and be joined, and the soundtrack added last:

```bash
node tools/readme-video/render.mjs --audio-only --out=soundtrack.wav
ffmpeg -f concat -safe 0 -i parts.txt -i soundtrack.wav -c:v copy -c:a aac -b:a 192k readme-video.mp4
```

GitHub only plays a video in a README from an uploaded attachment. Drag the MP4 into the README editor on github.com, then replace the `user-attachments` URL at the top of `README.md` with the one GitHub gives you.

## Keeping it true

The video shows no plugin counts or version numbers, so adding a plugin or cutting a release does not make it stale. What the plugins print on screen is real output. Before changing any of it, re-run its source:

| On screen | Source |
|---|---|
| Terraform scan: four findings, control IDs, 0% (0 of 8 controls), then 63% (5 of 8) after `--fix`, and the three appended blocks | `scan-iac.js` on lines 1 to 15 of `SRC` in `index.html`, saved as `terraform/main.tf` |
| Gap assessment: sources, document count, SCF version, the three Tier 1 findings and their SOC 2 and NIST control IDs | `gap-assessment.js SOC2,NIST-800-53-r5` on the `aws-inspector`, `github-inspector` and `okta-inspector` fixtures in `tests/fixtures/findings/`, with `acme` renamed to `skyline` |
| Evidence file: the start of `findings.normalized.json`, and the remediation `ref` and `automation` value listed for each finding | The file the same run writes into its report bundle |
| `compliance.yml` | The GitHub Actions workflow in `plugins/personas/engineer/skills/scan-iac/SKILL.md`, comments removed |

```bash
REPO=$(pwd)                      # run this line from the repository root
cd "$(mktemp -d)"                # everything below writes here, not into the repository

# Terraform scan: save lines 1 to 15 of SRC as terraform/main.tf first
mkdir terraform
node "$REPO/plugins/personas/engineer/scripts/scan-iac.js" ./terraform SOC2,PCI-DSS,NIST
node "$REPO/plugins/personas/engineer/scripts/scan-iac.js" ./terraform SOC2,PCI-DSS,NIST --fix
node "$REPO/plugins/personas/engineer/scripts/scan-iac.js" ./terraform SOC2,PCI-DSS,NIST

# Gap assessment and its evidence file (needs network for the SCF crosswalk)
mkdir cache && cp -r "$REPO"/tests/fixtures/findings/{aws-inspector,github-inspector,okta-inspector} cache/
grep -rl acme cache | xargs sed -i 's/acme/skyline/g'    # GNU sed; on macOS use sed -i ''
node "$REPO/plugins/personas/engineer/scripts/gap-assessment.js" SOC2,NIST-800-53-r5 --cache-dir=cache --report-dir=report
cat report/findings.normalized.json
```

Three things are staged, not output: the opening spreadsheet, and the two plain-language exchanges ("Which of these can you fix yourself?" and "Run this scan on every pull request"). The files shown in both are real; the wording of the replies is written for the video.

The window is an original mock of a desktop coding app and the engineer is an original character. Neither copies Anthropic's app or artwork.
