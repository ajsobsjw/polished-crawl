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

Before claiming the ~97% target, inventory eligible strings/templates by
surface for both engine pins. Include new game, inventory, skills/CRT,
targeting, confirmation prompts, log history, controls, and offline setup.
Report each surface separately and manually check common flows, colour,
keyboard/controller operation, search, and offline save/resume in both languages.
