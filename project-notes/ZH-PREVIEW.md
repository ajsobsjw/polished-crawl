# Simplified Chinese for preview

This work targets `preview` only. Stable `0.34.1` comes first, followed by
the pinned Trunk `0.36-a0` build. Forks can reuse matching translations, but
are outside the initial target. Unknown strings should remain in English.

`apps/orbrun/src/i18n` translates at the point of display. Keep original
strings in the game model and parse controls before translating. Do not pass
RC files, text input, chat, player names, or unidentified-item metadata through
translation. The homepage language control reloads from the original data.

## Measuring progress

Run `I18N_AUDIT=1 npm test -- i18n-replay-audit` (PowerShell:
`$env:I18N_AUDIT='1'; npm test -- i18n-replay-audit`). The audit counts distinct
visible game-message strings in the bundled clips, not all game text. A hit
requires a changed output containing Han characters; that does not verify
translation quality. The first run measured **2,651 / 4,575 (57.9%)** across
37 clips and five builds. These builds are not the current engine pins.

The skills, targeting/confirmation, history and combat/exploration passes
raised the observed message hit rate to **4,486 / 4,575 (98.1%)**. The audit
found 89 misses and flagged 58 hits with Latin words for review. Set
`I18N_MISSES_OUT` for a JSON list of misses and
`I18N_MIXED_OUT` for a review queue of source/output pairs with Latin words.
The latter includes legitimate keyboard labels, generated names and scroll
labels. The audit also prints channel breakdowns. Both pinned `mpr.h` files
agree on the channel numbering, and
both `message.cc` files distinguish normal history (starts at the end) from
the startup log (titled, not flagged to start at the end).

Run the existing offline browser workflow with `OFFLINE_TEST_ZH=1` to
exercise installation, basic skills and history display, and save/resume
using Chinese selectors. Its ordinary mode explicitly uses English. With
the pinned hosted engine binaries staged and checksums verified, these
checks passed in desktop Chromium and in a 390px touch viewport for both
engines and both languages. The matrix also checked the look-around help
and save-and-exit confirmation in the requested language. `OFFLINE_TEST_CHANNEL=trunk`
selects Trunk on Chromium; `OFFLINE_TEST_NARROW=1` sets that narrow viewport.
Neither mode by itself audits the full skills, targeting, history or gameplay
message corpus. The two pin source trees contain 3,714 and 3,791 direct
message-emitter call-site matches respectively; those raw counts include
non-translatable branches and omit other output paths, so they are not a
coverage denominator. The eligible pin-specific message inventory remains open.

### Pinned description catalogues

| Description catalogue | Stable `1eebc1a289` | Trunk `5324288027` |
| --- | ---: | ---: |
| God sections | 82/82 | 82/82 |
| Items (including ordinary weapons) | 306/306 | 320/320 |
| Fixed artefacts | 123/123 | 137/137 |
| Spells | 402/402 | 411/411 |

These counts require both a Chinese title and a Chinese description hit, not
full translation of every dynamic stat, status, prompt or variant. For each
pin, copy its `crawl-ref/source/dat/descript/{gods,items,unrand,spells}.txt`
into a directory and point `I18N_SOURCE_DIR` at it before running
`npm test -- i18n-catalogue`. The audit excludes tagged legacy descriptions.
With `I18N_AUDIT=1`, the test additionally reports bundled mutation data and
settings copy: 240/240 mutation name rows and 237/237 sampled detail rows
hit in the imported corpus. Mutation results are not yet pin-specific.

Before claiming the ~97% target, inventory eligible strings/templates by
surface for both engine pins. Include new game, inventory, skills/CRT,
targeting, confirmation prompts, log history, controls, and offline setup.
Report each surface separately and manually check common flows, colour,
keyboard/controller operation, search, and offline save/resume in both languages.
