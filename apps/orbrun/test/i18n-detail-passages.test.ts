import { afterEach, expect, it } from 'vitest'
import { setLang } from '../src/i18n'
import { describeDisplay, displayProse } from '../src/i18n/game-display'
import samples from './fixtures/describes.json'

afterEach(() => setLang('en'))

it('keeps live stats and spell slots while localizing both engines’ wrapped detail passages', async () => {
  await setLang('zh')
  for (const d of samples) {
    const fields = d.fields as { body?: string; desc?: string }
    const raw = fields.body || fields.desc || ''
    if (!raw) continue
    const shown = displayProse(describeDisplay(d.type, '', raw).body)
    expect(shown, d.id).not.toMatch(/Nought can Deform|While we were at grips|Nebuchadnezzar|Wie die Mächtigen|A jagged cluster|A miniature, desiccated|You have horns on your head|\bnone\b|Trigger chance:|Bite speed:/)
    expect(shown.match(/SPELLSET_PLACEHOLDER/g), d.id).toEqual(raw.match(/SPELLSET_PLACEHOLDER/g))
    if (d.id === 'mutation-horns') expect(shown).toMatch(/35%[\s\S]*11[\s\S]*身体构造/)
    if (d.id === 'talisman-maw') expect(shown).toContain('15 aut')
  }
})
