# T000083 → H000083 Transfer Audit

## Canonical Source

`T000083-snarc-numerical-distance-task` is canonical. H000083 is a browser-native re-authoring of its stable `main.py`, `config/config.yaml`, `src/run_trial.py`, and `src/utils.py` after the Python build and task-flow plot passed all gates.

## Alignment Matrix

| Contract | Python canonical | Web port | Status |
|---|---|---|---|
| Identity | T000083 / `snarc-numerical-distance-task` | H000083 / same slug | aligned |
| Block order | parity pair, then magnitude pair; seed-counterbalanced within each pair | same | aligned |
| Parity mappings | even-left and odd-left | same | aligned |
| Parity stimuli | digits 0–9 inside a white outline | same | aligned |
| Parity balance | full blocks: each digit 9× and 90 directed non-self transitions once cyclically | same invariant | aligned |
| Magnitude mappings | smaller-left and larger-left, reference 65 | same | aligned |
| Magnitude pools | close, medium, far × smaller/larger | same exact integer pools | aligned |
| Magnitude balance | 20 observations in each of six cells per full block | same | aligned |
| Practice/full counts | parity 12+90; magnitude 20+120 per mapping | same; 484 total | aligned |
| Parity timing | 0.3 s frame, 1.3 s target/response, 1.5 s ITI | same | aligned |
| Magnitude timing | 0.2 s cue, 1.8 s delay, 0.2 s target, 1.5 s response deadline, 1.5 s ITI | same | aligned |
| Response mappings | F left, J right | same | aligned |
| Feedback/adaptation | none | none | aligned |
| Reduced output | one logical row per trial | one logical row per trial | aligned |
| Summary | accuracy, correct RT, omissions by block/judgment | same field meaning | aligned |

## Intentional Web-Only Differences

- Serial trigger transport is replaced by the shared runner's `browser_event` driver.
- Registration, fullscreen/cursor behavior, operator quit, and export are owned by `psyflow-web`.
- Web CSS uses a CJK fallback font stack and pixel-oriented wrapping widths to preserve readable Chinese instructions.
- The JavaScript port uses a deterministic browser-safe PRNG seeded from `plan_seed`; exact pseudorandom trial order may differ from Python while every scientific balance constraint and counterbalancing rule is preserved.

## Validation

- Task-local TypeScript compilation: pass.
- TAPS `v0.2.0` Web validation: 5 pass, 0 warning, 0 fail.
- Full-profile generator audit: parity 90/90 unique cyclic directed transitions, each digit 9×, no adjacent repeats; magnitude six cells each 20×, no target 65.
- Shared runner production build: pass (84 HTML tasks discovered).
- Shared runner unit suite: 74 files and 141 tests passed.
- Browser smoke completion: all four mapping blocks completed with a temporary timing/count profile; 20 logical rows and 108 raw stage rows were reported. The committed config was restored to the canonical 484-trial profile afterward.
- Browser paths exercised: parity timeout and incorrect responses, magnitude timeout and correct responses, mapping reversal, block summaries, final summary, and completion/export panel.
- Visual browser checks: Chinese instructions, empty parity frame with centered digit, and unframed magnitude number are centered, legible, correctly scaled, and free of overlap.
- Browser console: no warnings or errors.

## Integration

`.github/workflows/notify-psyflow-web.yml` dispatches a shared-runner refresh on pushes to `main`. It expects `TASKBEACON_ORG_DISPATCH_TOKEN` with access to `TaskBeacon/psyflow-web` and `Contents: Read and write`.
