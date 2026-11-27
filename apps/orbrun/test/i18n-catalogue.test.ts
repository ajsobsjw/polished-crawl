// @vitest-environment happy-dom
import { afterEach, expect, it } from 'vitest'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import data from '../src/i18n/data/zh-descript.json'
import mutations from '../src/i18n/data/zh-mutations.json'
import { setLang, tTitle } from '../src/i18n'
import { describeDisplay, godHeading, godLine, godProse, menuLabel, visibleItemName } from '../src/i18n/game-display'
import { settingGroups, rowHint, settingValue } from '../src/settings-rows'
import { shellText } from '../src/i18n/shell'
import { localizeMutationDetail, translateMutationName, translateMutationRow } from '../src/i18n/mutations'
import { gameMessageText } from '../src/i18n/messages'
import { monsterQuotePane, monsterStatusPane, monsterTitle } from '../src/i18n/monster-detail'

const han = /\p{Script=Han}/u
afterEach(() => setLang('en'))

it.skipIf(!process.env.I18N_ARMOUR_SOURCE_DIR)('preserves the pinned armour egos and enchantments in both display surfaces', async () => {
  const source = readFileSync(join(process.env.I18N_ARMOUR_SOURCE_DIR!, 'item-name.cc'), 'utf8')
  const fullNames = source.split('const char* special_armour_type_name')[1].split('else')[0]
  const egos = [...new Set(Array.from(fullNames.matchAll(/case SPARM_\w+:\s*return "([^"]+)"/g), match => match[1]))]
    .filter(name => name !== 'obsolescence')
  expect(egos.length).toBeGreaterThan(40)
  await setLang('zh')
  const misses = egos.filter(ego => {
    const raw = `b - a +2 cloak of ${ego} (worn)`
    const detail = describeDisplay('describe-item', raw, '').title
    const row = menuLabel(`<lightgrey>${raw}</lightgrey>`, '', 'inventory')
    return /[A-Za-z]/.test(detail.slice(4)) || !detail.includes('+2') || !detail.includes('已穿戴') || row !== `<lightgrey>${detail}</lightgrey>`
  })
  console.info(`Armour ego names on both surfaces: ${egos.length - misses.length}/${egos.length}`)
  expect(misses).toEqual([])
})

it.skipIf(!process.env.I18N_MONSTER_SOURCE_DIR)('covers the pinned monster titles, descriptions, statuses and species quotes', async () => {
  await setLang('zh')
  const read = (path: string): [string, string][] => readFileSync(join(process.env.I18N_MONSTER_SOURCE_DIR!, path), 'utf8')
    .split(/^%%%%\s*$/m).map(block => block.split(/\r?\n/).filter(line => !line.startsWith('#')).join('\n').trim())
    .filter(Boolean).map(block => [block.split('\n')[0], block.slice(block.indexOf('\n') + 1).trim()])
  const titles = read('database/montitle.txt')
  const variants = new Map(titles)
  const monsters = read('descript/monsters.txt')
  const monsterEntries = new Map(monsters)
  const resolve = (key: string, entries: Map<string, string>, seen = new Set<string>()): string => {
    if (seen.has(key)) throw new Error(`Circular description reference: ${key}`)
    seen.add(key)
    const value = entries.get(key) ?? ''
    const alias = /^<([^>]+)>$/.exec(value)
    return alias ? resolve(alias[1], entries, seen) : value
  }
  const statuses = read('descript/monstatus.txt')
  const quotes = read('descript/quotes.txt').filter(([key]) => key.startsWith('__') ||
    monsters.some(([name]) => key === name) || ['lost soul', 'raven', 'vampire mosquito'].includes(key))
  const runtime = '<lightgrey>Max HP: ~60     </lightgrey>'
  expect(titles.length).toBeGreaterThan(75)
  expect(monsters.length).toBeGreaterThan(700)
  expect(statuses.length).toBeGreaterThan(130)
  expect(quotes.length).toBeGreaterThan(100)
  const unresolved = {
    titles: titles.filter(([, title]) => /[A-Za-z]/.test(monsterTitle(title))).map(([key]) => key),
    monsters: monsters.filter(([key]) => {
      const body = resolve(key, monsterEntries)
      if (body.includes('{{')) return false // the server renders these scripts, not the client
      const shown = describeDisplay('describe-monster', variants.get(`${key} title`) ?? key, `${body}\n\n${runtime}`).body
      return !han.test(shown.replace(/<[^>]+>/g, '').split('最大生命')[0]) || !shown.includes('~60')
    }).map(([key]) => key),
    statuses: statuses.filter(([key, body]) => {
      const heading = key.replace(/ monstatus$/, '')
      const output = monsterStatusPane(`<white>${heading}:<lightgrey>\n   ${body}`)
      return !han.test(output.split('\n')[0]) || !han.test(output.split('\n').slice(1).join('\n'))
    }).map(([key]) => key),
    quotes: quotes.filter(([, body]) => !/^<[^>]+>$/.test(body) && !han.test(monsterQuotePane(body))).map(([key]) => key),
  }
  console.info('Pinned monster catalogue counts:', { titles: titles.length, monsters: monsters.length, statuses: statuses.length, quotes: quotes.length })
  expect(unresolved).toEqual({ titles: [], monsters: [], statuses: [], quotes: [] })
})

it.skipIf(!process.env.I18N_SPELL_SOURCE_DIR)('localizes the pinned religion power table as displayed by the engine', async () => {
  await setLang('zh')
  const source = readFileSync(join(process.env.I18N_SPELL_SOURCE_DIR!, 'religion.cc'), 'utf8')
    .split('static vector<vector<god_power>> god_powers =')[1].split('static bool god_powers_init')[0]
  const lines = new Set<string>()
  for (const [, row] of source.matchAll(/\{\s*-?\d+,\s*(?:ABIL_\w+,\s*)?((?:"(?:[^"\\]|\\.)*"\s*,?\s*)+)\}/g)) {
    const strings = [...row.matchAll(/"(?:[^"\\]|\\.)*"/g)].map(([literal]) => JSON.parse(literal) as string)
    const general = strings[2] || strings[0]
    if (!general) continue
    for (const line of (/^[A-Z]/.test(general) ? general : `You can ${general}.`).split('\n')) if (line.trim()) lines.add(line.trim())
  }
  expect(lines.size).toBeGreaterThan(120)
  const misses = [...lines].filter(line => !han.test(godLine(line)))
  console.info(`Granted power table: ${lines.size - misses.length}/${lines.size}`)
  expect(misses).toEqual([])
})

it.skipIf(!process.env.I18N_SPELL_SOURCE_DIR)('covers literal casting and spell-effect blockers in the pinned engine', async () => {
  await setLang('zh')
  const source = readFileSync(join(process.env.I18N_SPELL_SOURCE_DIR!, 'spl-util.cc'), 'utf8')
  const start = source.indexOf('string casting_uselessness_reason(')
  const detail = source.indexOf('string spell_uselessness_reason(', start + 1)
  const end = source.indexOf('\n}', detail)
  expect(start).toBeGreaterThanOrEqual(0)
  expect(detail).toBeGreaterThan(start)
  expect(end).toBeGreaterThan(detail)
  const reasons = new Set([...source.slice(start, end).matchAll(/return\s+((?:"[^"\r\n]*"\s*)+);/g)]
    .map(([, literal]) => literal.trim().slice(1, -1).replace(/"\s*"/g, '')).filter(Boolean))
  expect(reasons.size).toBeGreaterThan(50)
  const misses = [...reasons].filter(reason => {
    const message = gameMessageText(`<red>${reason}</red>`, 0)
    const detail = describeDisplay('describe-spell', 'Blink', `Move a short distance.\nLevel: 2        School: Translocation\n\nThis spell would have no effect right now because ${reason}`).body
    return !/^<red>\p{Script=Han}.*<\/red>$/u.test(message) || !detail.includes('施放它不会产生效果。') || detail.includes(reason)
  })
  console.info(`Casting restriction literals: ${reasons.size - misses.length}/${reasons.size}`)
  expect(misses).toEqual([])
})

it.skipIf(!process.env.I18N_MUTATION_HEADER)('reports mutation names, traits and messages from a pinned engine', async () => {
  await setLang('zh')
  const source = readFileSync(process.env.I18N_MUTATION_HEADER!, 'utf8').replace(/\r\n/g, '\n')
  const table = source.split('static const mutation_def mut_data[] =')[1]?.split(/^};/m)[0] ?? ''
  const blocks = table.split(/^\{ (?=MUT_)/m).slice(1)
  expect(blocks.length).toBeGreaterThan(0)
  expect(blocks.length).toBe([...table.matchAll(/^\{ MUT_/gm)].length)
  const names = new Set<string>()
  const fields = { have: new Set<string>(), gain: new Set<string>(), lose: new Set<string>(), will_gain: new Set<string>() }
  const keys = ['have', 'gain', 'lose', 'will_gain'] as const
  const array = /\{\s*((?:"(?:[^"\\]|\\.)*"\s*,?\s*)+)\s*\}/g
  for (const block of blocks) {
    const entry = /^MUT_\w+,[^"\n]*\s*("(?:[^"\\]|\\.)*"),/.exec(block)
    if (!entry) throw new Error(`Could not read mutation ${block.split(',')[0]}`)
    const name = JSON.parse(entry[1]) as string
    if (name) names.add(name)
    const arrays = [...block.slice(entry[0].length).replace(/^\s*\/\/[^\n]*/gm, '').matchAll(array)]
    if (arrays.length < 3 || arrays.length > 4) throw new Error(`Could not read mutation rows for ${block.split(',')[0]}`)
    for (const [i, [, rows]] of arrays.entries()) {
      for (const [literal] of rows.replace(/"\s*\n\s*"/g, '').matchAll(/"(?:[^"\\]|\\.)*"/g)) {
        const text = (JSON.parse(literal) as string).trim()
        if (text) fields[keys[i]].add(text)
      }
    }
  }
  const missingNames = [...names].filter(name => !han.test(translateMutationName(name)))
  const misses = Object.fromEntries(keys.map(key => [key, [...fields[key]].filter(text => !han.test(
    key === 'gain' || key === 'lose' ? gameMessageText(text, 0) : translateMutationRow(text),
  ))]))
  console.info('Pinned mutation table', { names: names.size, missingNames, fields: keys.map(key => ({
    field: key, total: fields[key].size, misses: misses[key].length,
  })) })
  if (process.env.I18N_MUTATION_MISSES_OUT) writeFileSync(process.env.I18N_MUTATION_MISSES_OUT, JSON.stringify(misses, null, 2))
  expect({ missingNames, misses }).toEqual({ missingNames: [], misses: { have: [], gain: [], lose: [], will_gain: [] } })
})

it.skipIf(process.env.I18N_AUDIT !== '1')('reports both name and prose hits for the bundled content catalogues', async () => {
  await setLang('zh')
  const body = 'Untranslated source paragraph.'
  for (const kind of ['gods', 'items', 'unrand', 'spells'] as const) {
    const rows = Object.keys(data[kind]).map(key => {
      const section = / (powers|wrath|extra)$/.exec(key)?.[1] as 'powers' | 'wrath' | 'extra' | undefined
      const name = kind === 'gods' && section ? key.slice(0, -section.length - 1) : key.replace(/ spell$/, '')
      const item = kind === 'items' || kind === 'unrand'
      return { key, nameHit: han.test(item ? visibleItemName(name) : tTitle(name)), proseHit: han.test(kind === 'gods'
        ? godProse(name, section ?? 'description', body)
        : describeDisplay(item ? 'describe-item' : 'describe-spell', name, body).body) }
    })
    const missed = (key: 'nameHit' | 'proseHit') => rows.filter(row => !row[key]).map(row => row.key)
    console.info(kind, { rows: rows.length, nameHits: rows.length - missed('nameHit').length, proseHits: rows.length - missed('proseHit').length,
      nameMisses: missed('nameHit').slice(0, 25), proseMisses: missed('proseHit').slice(0, 25) })
    expect(rows.some(row => row.nameHit && row.proseHit)).toBe(true)
  }
  const captures: Record<string, string> = { 'protean grace': '+2 EV and Slay +1 from this mutation.', trickster: '1.5', mnemnophage: '2', 'mark of carnage': 'acid or metal splinters', 'mark of annihilation': 'fire or lava' }
  const mutationNames = Object.values(mutations.names)
  const mutationProse = Object.entries(mutations.descriptions)
  const missingNames = mutationNames.filter(name => !han.test(translateMutationName(name)))
  const missingProse = mutationProse.flatMap(([key, [en]]) => {
    const body = en.replace('%value%', captures[key] ?? '%value%').replace('%key%', 'a')
    return han.test(localizeMutationDetail(`${key} (level 1/3)`, body)?.body ?? '') ? [] : [key]
  })
  console.info('mutations', { names: mutationNames.length, prose: mutationProse.length, missingNames, missingProse })
  const settings = new Set(settingGroups().flatMap(g => [g.group, g.hint, ...g.rows.flatMap(r => [r.label, r.section ?? '', rowHint(r), settingValue(r)])]))
  const misses = [...settings].filter(s => /[A-Za-z]{2}/.test(s) && !han.test(shellText(s)))
  console.info('settings copy misses', misses)
})

it.skipIf(!process.env.I18N_SOURCE_DIR)('checks names and prose against a pinned engine description catalogue', async () => {
  await setLang('zh')
  const misses: string[] = []
  const renderedFallbacks: string[] = []
  for (const kind of ['gods', 'items', 'unrand', 'spells'] as const) {
    const source = readFileSync(join(process.env.I18N_SOURCE_DIR!, `${kind}.txt`), 'utf8').replace(/^\uFEFF/, '')
    const entries = source.split(/^%%%%[^\S\n]*$/m).slice(1).flatMap(block => {
      // Historical descriptions are kept in the upstream text files even for
      // removed objects. Report live catalogue entries separately from them.
      if (/^\s*# TAG_MAJOR_VERSION == 34/.test(block)) return []
      const [key, ...lines] = block.trim().split(/\r?\n/).filter(line => !line.startsWith('#'))
      return key ? [{ key, body: lines.join('\n').trim() }] : []
    })
    let hits = 0
    let multi = 0
    for (const { key, body: rawBody } of entries) {
      // Compile-time references are resolved by Crawl before sending a page.
      // Give the adapter a visible paragraph in that case, not a pseudo-tag.
      const scripted = rawBody.includes('{{')
      const body = scripted || /^<[^<>]+>$/.test(rawBody) ? 'English description resolved by the engine.' : rawBody
      const section = kind === 'gods' ? / (powers|wrath|extra)$/.exec(key)?.[1] as 'powers' | 'wrath' | 'extra' | undefined : undefined
      const name = section ? key.slice(0, -section.length - 1) : key.replace(/ spell$/, '')
      const item = kind === 'items' || kind === 'unrand'
      const godName = name === 'Wu Jian' ? 'The Wu Jian Council' : name === 'the Shining One' ? 'The Shining One' : `${name} the Sample Epithet`
      const title = kind === 'gods' ? godHeading(godName) : item ? visibleItemName(name) : tTitle(name)
      const prose = kind === 'gods' ? godProse(godName, section ?? 'description', body) : describeDisplay(item ? 'describe-item' : 'describe-spell', name, body).body
      if (han.test(title) && han.test(prose)) hits++
      else if (item && scripted && han.test(title) && prose === body) renderedFallbacks.push(`${kind}: ${key}`)
      else misses.push(`${kind}: ${key} (${!han.test(title) ? 'name' : 'prose'})`)
      expect(prose, key).not.toContain('{{')
      if (kind === 'spells') {
        const paragraphs = body.split(/\n[ \t]*\n/)
        if (paragraphs.length > 1) {
          multi++
          const shown = describeDisplay('describe-spell', name, `${body}\nLevel: 3        School: Fire        Fail: 22%`).body
          for (const paragraph of paragraphs) expect(shown, key).not.toContain(paragraph)
          expect(shown, key).toContain('失败率：22%')
        }
      }
    }
    console.info(`${kind}: ${hits}/${entries.length} name and prose hits`)
    if (kind === 'spells') console.info(`Spell pages checked for duplicate multi-paragraph prose: ${multi}`)
  }
  console.info('Scripted item prose left to the engine (not counted as translated):', renderedFallbacks)
  expect(misses).toEqual([])
})
