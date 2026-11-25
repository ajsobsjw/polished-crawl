import { afterEach, describe, expect, it } from 'vitest'
import { cutRow, rowLength, wrapRow } from '../src/grid/rows'
import { setLang } from '../src/i18n'
import { describeDisplay, menuLabel } from '../src/i18n/game-display'
import { gameChoice, offlineState, shellText } from '../src/i18n/shell'
import { gameMessageText } from '../src/i18n/messages'

afterEach(() => setLang('en'))

describe('Chinese preview', () => {
  it('fits full-width characters in a coloured grid without splitting them', () => {
    const row = [{ text: '护甲:7', fg: 6 }]
    expect(rowLength(row)).toBe(6)
    expect(cutRow(row, 3)).toEqual([{ text: '护', fg: 6 }])
    expect(wrapRow(row, 4)).toEqual([[{ text: '护甲', fg: 6 }], [{ text: ':7', fg: 6 }]])
  })

  it('localizes offline state and stock version names without rewriting fork names', async () => {
    await setLang('zh')
    expect(shellText('Play Offline')).toBe('离线游玩')
    expect(shellText('Downloading 61%')).toBe('正在下载 61%')
    expect(offlineState('Stable', true, '0.34.1')).toBe('稳定版 · 离线已就绪 · 0.34.1')
    expect(gameChoice('Play HellCrawl')).toBe('游玩 HellCrawl')
    expect(gameChoice('Continue DCSS trunk')).toBe('继续 DCSS 开发版')
  })

  it('keeps mutation keys, colours, and raw payload; English restores the original display', async () => {
    const payload = Object.freeze({ title: 'Camouflage (level 1/3)', body:
      'Your skin changes colour to match your surroundings. Each level of this mutation provides Stealth+.\n\nCategory: [<darkgrey>Substance</darkgrey>]' })
    const row = 'a - <lightgrey>Your skin changes colour to match your surroundings (Stealth+).</lightgrey>'
    await setLang('zh')
    expect(describeDisplay('describe-generic', payload.title, payload.body)).toMatchObject({ title: '伪装（等级 1/3）' })
    expect(describeDisplay('describe-generic', payload.title, payload.body).body).toContain('<darkgrey>物质</darkgrey>')
    expect(menuLabel(row, 'Innate Abilities, Weirdness & Mutations', undefined)).toMatch(/^a - <lightgrey>你的皮肤/)
    await setLang('en')
    expect(describeDisplay('describe-generic', payload.title, payload.body)).toEqual(payload)
    expect(menuLabel(row, 'Innate Abilities, Weirdness & Mutations', undefined)).toBe(row)
  })

  it('retains colour switches, launcher messages, and untyped source strings', async () => {
    const line = '<red>You feel a surge of power!<lightgrey>'
    const mixed = '<red>You feel a <green>surge of power!<lightgrey>'
    await setLang('zh')
    expect(gameMessageText(line, 0)).toMatch(/^<red>[^<>]*\p{Script=Han}[^<>]*<lightgrey>$/u)
    expect(gameMessageText(mixed, 0)).toBe(mixed)
    expect(gameMessageText(line, 32)).toBe(line)
    expect(gameMessageText(line)).toBe(line)
    await setLang('en')
    expect(gameMessageText(line, 0)).toBe(line)
  })
})
