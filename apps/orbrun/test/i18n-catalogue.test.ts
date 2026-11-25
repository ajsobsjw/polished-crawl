// @vitest-environment happy-dom
import { afterEach, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import data from '../src/i18n/data/zh-descript.json'
import mutations from '../src/i18n/data/zh-mutations.json'
import { setLang, tTitle } from '../src/i18n'
import { describeDisplay, godProse, visibleItemName } from '../src/i18n/game-display'
import { settingGroups, rowHint, settingValue } from '../src/settings-rows'
import { shellText } from '../src/i18n/shell'
import { localizeMutationDetail, translateMutationName, translateMutationRow } from '../src/i18n/mutations'

const han = /\p{Script=Han}/u
afterEach(() => setLang('en'))

it.skipIf(!process.env.I18N_MUTATION_HEADER)('reports mutation names and current traits from a pinned engine', async () => {
  await setLang('zh')
  const source = readFileSync(process.env.I18N_MUTATION_HEADER!, 'utf8').replace(/\r\n/g, '\n')
  const table = source.split('static const mutation_def mut_data[] =')[1]?.split(/^};/m)[0] ?? ''
  const blocks = table.split(/^\{ (?=MUT_)/m).slice(1)
  expect(blocks.length).toBeGreaterThan(0)
  expect(blocks.length).toBe([...table.matchAll(/^\{ MUT_/gm)].length)
  const names = new Set<string>()
  const traits = new Set<string>()
  for (const block of blocks) {
    const entry = /^MUT_\w+,[^"\n]*\s*("(?:[^"\\]|\\.)*"),\s*(?:\/\/[^\n]*\n\s*)*\{([^}]+)\}/.exec(block)
    if (!entry) throw new Error(`Could not read mutation ${block.split(',')[0]}`)
    const name = JSON.parse(entry[1]) as string
    if (name) names.add(name)
    const rows = entry[2].replace(/"\s*\n\s*"/g, '')
    for (const [literal] of rows.matchAll(/"(?:[^"\\]|\\.)*"/g)) {
      const trait = (JSON.parse(literal) as string).trim()
      if (trait) traits.add(trait)
    }
  }
  const missingNames = [...names].filter(name => !han.test(translateMutationName(name)))
  const missingTraits = [...traits].filter(trait => !han.test(translateMutationRow(trait)))
  console.info('Pinned mutation table', { names: names.size, traits: traits.size, missingNames, missingTraits })
  expect({ missingNames, missingTraits }).toEqual({ missingNames: [], missingTraits: [] })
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
  for (const kind of ['gods', 'items', 'unrand', 'spells'] as const) {
    const source = readFileSync(join(process.env.I18N_SOURCE_DIR!, `${kind}.txt`), 'utf8').replace(/^\uFEFF/, '')
    const entries = source.split(/^%%%%[^\S\n]*$/m).slice(1).flatMap(block => {
      // Historical descriptions are kept in the upstream text files even for
      // removed objects. Report live catalogue entries separately from them.
      if (/^\s*# TAG_MAJOR_VERSION == 34/.test(block)) return []
      const [key, ...lines] = block.split(/\r?\n/).filter(line => line.trim() && !line.startsWith('#'))
      return key ? [{ key, body: lines.join('\n') }] : []
    })
    let hits = 0
    for (const { key, body: rawBody } of entries) {
      // Compile-time references are resolved by Crawl before sending a page.
      // Give the adapter a visible paragraph in that case, not a pseudo-tag.
      const body = /^<[^<>]+>$/.test(rawBody.trim()) ? 'English description resolved by the engine.' : rawBody
      const section = kind === 'gods' ? / (powers|wrath|extra)$/.exec(key)?.[1] as 'powers' | 'wrath' | 'extra' | undefined : undefined
      const name = section ? key.slice(0, -section.length - 1) : key.replace(/ spell$/, '')
      const item = kind === 'items' || kind === 'unrand'
      const title = item ? visibleItemName(name) : tTitle(name)
      const prose = kind === 'gods' ? godProse(name, section ?? 'description', body) : describeDisplay(item ? 'describe-item' : 'describe-spell', name, body).body
      if (han.test(title) && han.test(prose)) hits++
      else misses.push(`${kind}: ${key} (${!han.test(title) ? 'name' : 'prose'})`)
    }
    console.info(`${kind}: ${hits}/${entries.length} name and prose hits`)
  }
  expect(misses).toEqual([])
})
