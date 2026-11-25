// Phase D (light): replace the English prose block of a describe overlay with
// the Chinese description from dat/descript/zh, keyed by the English name that
// the overlay title carries. Computed lines (base armour, enchantability…) are
// kept below the prose and translated by the normal label rules.

import { getLang, setProseLookup } from './index'
import { MANUAL_PROSE } from './manual-zh'
import { EGO_PROSE, translateEgoProse } from './egos'
import { previewDescriptions } from './preview-content'

type DescDict = Record<string, Record<string, string>> & {
  pairs?: Record<string, string>
  monstatus?: Record<string, string>
}

let dict: DescDict | null = null
let loading: Promise<void> | null = null
let proseMap: Map<string, string> | null = null
const norm = (s: string): string => s.replace(/\s+/g, ' ').trim()

const ORDER = ['items', 'monsters', 'spells', 'gods', 'features', 'unrand', 'ability', 'status', 'species', 'backgrounds', 'skills'] as const
const missingReferences: ReadonlyMap<string, string> = new Map([
  ['Berserk ability', '使施法者陷入狂暴状态。狂暴会暂时提升生命值、行动速度和近战伤害；狂暴结束后，施法者会感到疲惫。'],
])

// The exported database contains engine-side Lua. Use neutral Chinese prose
// for the eel's species-dependent anatomy and fall back to rendered server
// prose for templates that do not yet have a client-safe translation.
const eelDescription = '一块奇异的海化石，装饰着鲍鱼壳和珍珠。佩戴后会化出一对扭动的电鳗。攻击敌人时，电鳗有时会释放电弧，击中相连的目标。佩戴者的生命值降至危险水平时，电鳗会放出更强的电击。'
const bookDescriptions = new Map([
  ['book of the grave', '一本厚重的死灵法术书。触碰它的人往往会感到莫名不安，仿佛书页之间埋藏着什么不洁之物。'],
  ['book of spontaneous combustion', '一本厚重的巨著。书写用的墨水极易燃烧，连翻开书页都得小心；其中记载的咒语威力不容小觑。'],
  ['book of the wilderness', '这本书记载着从远方蛮荒之地搜集来的知识，可召唤那里的生物为读者效力。'],
])
const bookDetails: Array<[RegExp, string]> = [
  [/smells? faintly of (?:dirt|earth) and decay/i, '它的羊皮纸隐约散发出泥土和腐朽的气味。'],
  [/smell(?:s|ing)? (?:faintly of|of) sulphur|faint smell of sulphur/i, '它干燥的书页散发着淡淡的硫磺味。'],
  [/smells distressingly musty\./i, '它有股难闻的霉味。'],
]

export function loadDescript(): Promise<void> {
  if (dict) return Promise.resolve()
  if (!loading) {
    loading = import('./data/zh-descript.json').then((mod) => {
      const raw = (mod.default ?? mod) as unknown as DescDict
      dict = { ...raw }
      for (const [kind, entries] of Object.entries(previewDescriptions)) {
        dict[kind] = { ...raw[kind], ...Object.fromEntries(Object.entries(entries).map(([name, [, prose]]) => [kind === 'spells' ? `${name} spell` : name, prose])) }
      }
      // Whole-paragraph pairs (species/background blurbs shown verbatim on the
      // new-game screen). Whitespace is normalised on both sides because the
      // wire text is reflowed and the database keeps hard line breaks.
      const map = new Map<string, string>()
      // Status descriptions can carry colour markup (the engine resolves
      // "[[… monstatus]]" references before sending); keys are matched against
      // plain text, so drop tags on the key side only.
      for (const [en, zh] of Object.entries(raw.pairs ?? {})) {
        if (zh.includes('{{')) continue
        map.set(norm(en.replace(/<[^>]*>/g, '')), zh)
      }
      // Hand-written prose for content newer than the 0.34.1 Chinese database.
      for (const [en, zh] of Object.entries(MANUAL_PROSE)) map.set(norm(en), zh)
      for (const [en, zh] of Object.entries(EGO_PROSE)) map.set(norm(en), zh)
      proseMap = map
      setProseLookup((text) => map.get(norm(text)) ?? translateEgoProse(text))
    })
  }
  return loading
}

/** Whole-paragraph prose from dat/descript (quotes, species blurbs, …). */
export function lookupProse(text: string): string | null {
  if (!proseMap || !text) return null
  const plain = norm(text.replace(/<[^>]*>/g, ''))
  return plain ? proseMap.get(plain) ?? null : null
}

/** The localized "Tag: body" description from dat/descript/zh/monstatus.txt. */
export function lookupMonsterStatus(tag: string): string | null {
  const table = dict?.monstatus
  if (!table || !tag) return null
  const key = tag.trim().toLowerCase()
  return table[key] ?? table[tag.trim()] ?? null
}

/** Strip the hotkey, article, enchantment and qualifiers from an overlay title. */
export function describeName(title: string): string {
  let s = title.replace(/<[^>]*>/g, '').trim()
  s = s.replace(/^\s*(?:\([^)]\)|[A-Za-z0-9*!?])\s+[-+#$]\s+/, '')
  s = s.replace(/\{[^}]*\}/g, '')          // artefact property braces
  s = s.replace(/\.\s*$/, '')
  s = s.replace(/\s*\([^)]*\)\s*$/, '')
  s = s.replace(/^(?:a|an|the)\s+/i, '')
  s = s.replace(/^[+-]\d+\s+/, '')
  return s.trim()
}

function findProse(name: string, kinds?: string[], visited = new Set<string>()): string | null {
  if (!dict) return null
  const candidates = [name, name.toLowerCase()]
  // The spell database keys carry a " spell" suffix ("Magic Dart spell").
  if (dict.spells && (!kinds || kinds.includes('spells'))) candidates.push(`${name} spell`, `${name.toLowerCase()} spell`)
  // Typed pages must not resolve a shared name from another catalogue.
  const order = kinds ?? [...ORDER]
  for (const kind of order) {
    const table = dict[kind]
    if (!table) continue
    for (const cand of [...candidates, `the ${name.toLowerCase()}`]) {
      const id = `${kind}:${cand}`
      if (visited.has(id)) continue
      const hit = table[cand]
      if (!hit) continue
      if (kind === 'items' && cand === 'eel talisman') return eelDescription
      if (hit.includes('{{')) continue
      // The exported description database keeps upstream cross-references.
      // Resolve them in the intended catalogue instead of rendering them as tags.
      const ref = /^<([^<>]+)>$/.exec(hit.trim())?.[1]
      if (!ref) return hit
      visited.add(id)
      const resolved = findProse(ref, ref.endsWith(' ability') ? ['ability'] : [kind], visited) ?? missingReferences.get(ref)
      if (resolved) return resolved
    }
  }
  return null
}

/** Translate a complete server-provided god section by its database key. */
export function translateGodSection(name: string, section: 'description' | 'powers' | 'wrath' | 'extra', text: string): string {
  if (getLang() !== 'zh' || !text) return text
  const god = name.replace(/<[^>]*>/g, '').trim()
  const key = god + (section === 'description' ? '' : ` ${section}`)
  return findProse(key, ['gods']) ?? text
}

// Which describe page type reads which database table first. Without this,
// "Foxfire" (a spell and a monster) resolves against monsters and the spell
// page shows the monster's prose.
const TYPE_KINDS: Record<string, string[]> = {
  'describe-spell': ['spells'],
  'describe-monster': ['monsters'],
  'describe-item': ['items', 'unrand'],
  'describe-god': ['gods'],
  'describe-feature': ['features'],
  'describe-skill': ['skills'],
}

/** Plain paragraph text, ignoring markup and the spellset slot marker. */
function plainOf(para: string): string {
  return norm(para.replace(/<[^>]*>/g, '').replace(/SPELLSET_PLACEHOLDER/g, ''))
}

export function zhDescribe(title: string, body: string, type?: string): string | null {
  if (getLang() !== 'zh' || !dict || !body) return null
  const paras = body.split(/\n[ \t]*\n/)
  const idx = paras.findIndex((p) => p.replace(/<[^>]*>/g, '').trim() !== '')
  if (idx < 0) return null
  const out = paras.slice()
  let changed = false
  const kinds = TYPE_KINDS[type ?? '']
  const name = describeName(title)
  let prose = title ? findProse(name, kinds) : null
  const book = type === 'describe-item' && bookDescriptions.get(name)
  if (book) prose = book + (bookDetails.find(([pattern]) => pattern.test(plainOf(paras[idx])))?.[1] ?? '')
  // Pages without a usable title (describe-god carries the name only in the
  // body) still match by their opening paragraph, which is the database text.
  if (!prose && (!type || type === 'describe-god') && proseMap) {
    prose = proseMap.get(plainOf(paras[idx])) ?? null
  }
  if (prose) {
    if (type === 'describe-spell') {
      // Both spell panels append runtime text after the entire database
      // entry. The monster panel has no Level/School heading.
      const stats = /\n+(?=[ \t]*(?:Level: \d+[ \t]+Schools?:|Range\s*:|Defences\s*:|Resists\s*:|[^\n]+ creates living [^\n]+ spells\.|If you are struck by this,|You currently have no enchantments that could be removed by this\.|<magenta>(?:This spell cannot be performed|When cast) via Aphotic Marionette|[^\n]+ can sustain at most [^\n]+ summoned by this spell\.|Chance to defeat your Will:|You cannot be affected by this spell right now\.|_{5,}\s*(?:\n|$)))/.exec(body)
      if (stats) {
        const tail = body.slice(stats.index + stats[0].length)
        return prose + '\n\n' + localizeSpellQuotes(tail)
      }
    }
    // Keep the spellset slot marker (it is replaced by the real list later).
    const slot = /(?:<[^>]*>)?SPELLSET_PLACEHOLDER/.exec(paras[idx])?.[0] ?? ''
    out[idx] = prose + slot
    changed = true
  }
  // Every other paragraph that is a database quote (the Quote: section of a
  // monster/item page) also gets its localized twin.
  if (proseMap) {
    for (let i = 0; i < out.length; i++) {
      if (i === idx && prose) continue
      const plain = plainOf(out[i])
      const scent = book && bookDetails.find(([pattern]) => pattern.test(plain))
      if (scent) {
        out[i] = scent[1] + (/(?:<[^>]*>)?SPELLSET_PLACEHOLDER/.exec(out[i])?.[0] ?? '')
        continue
      }
      if (plain.length < 20) continue
      const pair = proseMap.get(plain)
      if (pair) {
        const slot = /(?:<[^>]*>)?SPELLSET_PLACEHOLDER/.exec(out[i])?.[0] ?? ''
        out[i] = pair + slot
        changed = true
      }
    }
  }
  return changed ? out.join('\n\n') : null
}

function localizeSpellQuotes(tail: string): string {
  return tail.replace(/(\n_{5,}\s*)(<darkgrey>)([\s\S]*?)(<\/darkgrey>\s*)$/i,
    (all, rule, open, quote, close) => {
      const translated = lookupProse(quote)
      return translated ? rule + open + translated + close : all
    })
}
