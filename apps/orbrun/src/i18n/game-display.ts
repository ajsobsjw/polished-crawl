import { stripDcss } from '../game/dcss-colors'
import { isZh, t, tItem, tTitle } from './index'
import { translateBody } from './body'
import { lookupProse, translateGodSection, zhDescribe } from './describe'
import { isMutationMenu, localizeMutationDetail, translateMutationRow } from './mutations'

export function menuLabel(text: string, title: string, tag: string | undefined): string {
  if (!isZh()) return text
  if (isMutationMenu(title)) return translateMutationRow(text)
  const kind = tag ?? ''
  if (!/^(inventory|pickup|pick_up|use_item|drop|shop|shopping_list|spell|spells|mem|memorise|ability|abilities|abil)$/.test(kind)) return text
  const plain = stripDcss(text)
  // Replace only a contiguous run so formatted key prefixes and any coloured
  // metadata stay in place when we cannot safely map an entire styled row.
  const row = /^\s*(?:\S\s+[-+#$]\s+)?(\S.*?)\s*$/.exec(plain)
  if (!row) return text
  const convert = /^(spell|spells|mem|memorise|ability|abilities|abil)$/.test(kind) ? t : visibleItemName
  return formattedLabel(text, convert, row[1])
}

/** Translate a single text run without moving colour tags or consuming printed keys. */
export function formattedLabel(text: string, convert = tTitle, plain = stripDcss(text).trim()): string {
  if (!isZh() || !plain) return text
  const zh = convert(plain)
  if (zh === plain) return text
  let replaced = false
  return text.split(/(<\/?(?:bg:)?[a-z]+>)/i).map((run, i) => {
    if (i % 2 || replaced || !run.includes(plain)) return run
    replaced = true
    return run.replace(plain, () => zh)
  }).join('')
}

export function choiceLabel(text: string): string {
  const plain = stripDcss(text).trim().replace(/^(?:\S\s+[-–:]\s+|\(\S\)\s*)/, '')
  return formattedLabel(text, tTitle, plain)
}

export function displayProse(text: string): string {
  if (!isZh()) return text
  return text.split(/(\n[ \t]*\n)/).map(part => formattedLabel(part, plain => lookupProse(plain) ?? t(plain))).join('')
}

const godResources: Record<string, string> = { MP: '法力', HP: '生命', Piety: '虔诚', Gold: '金币', Exhaustion: '疲劳', Drain: '汲取', Breath: '吐息', None: '无', Free: '免费' }

const itemNames = new Map([
  ['Sulking Sword', '赌气之剑'], ["Cigotuvi's embrace", '奇戈图维的拥抱'], ["Hermit's pendant", '隐士吊坠'],
])

export function visibleItemName(text: string): string {
  return isZh() ? itemNames.get(text) ?? tItem(text) : text
}

export function godCost(raw: string): string {
  if (!isZh()) return raw
  const m = /^\((.*)\)$/.exec(raw)
  if (!m) return raw
  const costs = m[1].split(', ').map(part => {
    const match = /^(\d+ )?([A-Za-z]+)(-*)$/.exec(part)
    const resource = match && Object.keys(godResources).find(key => key.toLowerCase() === match[2].toLowerCase())
    return match && resource ? `${match[1] ?? ''}${godResources[resource]}${match[3]}` : null
  })
  return costs.every(Boolean) ? `（${costs.join('、')}）` : raw
}

export function godLine(text: string): string {
  return formattedLabel(text, plain => {
    const favour = /^(A prized avatar of|A favoured servant of) (.+)\.$/.exec(plain)
    if (favour && t(favour[2]) !== favour[2]) return `你是${t(favour[2])}${favour[1] === 'A prized avatar of' ? '器重的化身' : '宠爱的仆从'}。`
    const mood = /^(.+) (is pleased with you|is aware of your devotion|is noncommittal)\.$/.exec(plain)
    if (mood && t(mood[1]) !== mood[1]) return t(mood[1]) + ({ 'is pleased with you': '对你感到满意。', 'is aware of your devotion': '察觉到了你的虔诚。', 'is noncommittal': '对你不置可否。' } as Record<string, string>)[mood[2]]
    return t(plain)
  })
}

export function godProse(name: string, section: 'description' | 'powers' | 'wrath' | 'extra', body: string): string {
  const display = translateGodSection(name, section, body)
  return display === body ? displayProse(body) : display
}

export function describeDisplay(type: string, title: string, body: string) {
  if (!isZh()) return { title, body }
  const plain = stripDcss(title)
  if (type === 'describe-generic') {
    const mutation = localizeMutationDetail(plain, body)
    if (mutation) return { ...mutation, title: formattedLabel(title, () => mutation.title, plain) }
  }
  const zh = type === 'describe-item' ? visibleItemName(plain) : tTitle(plain)
  return { title: formattedLabel(title, () => zh, plain),
    body: translateBody(zhDescribe(plain, body, type) ?? body) }
}
