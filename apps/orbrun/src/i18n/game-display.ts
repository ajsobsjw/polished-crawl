import { stripDcss } from '../game/dcss-colors'
import { isZh, tItem, tTitle } from './index'
import { translateBody } from './body'
import { zhDescribe } from './describe'
import { isMutationMenu, localizeMutationDetail, translateMutationRow } from './mutations'

export function menuLabel(text: string, title: string, tag: string | undefined): string {
  if (!isZh()) return text
  if (isMutationMenu(title)) return translateMutationRow(text)
  if (!/^(inventory|pickup|use_item|drop|shop|spell|ability)$/.test(tag ?? '')) return text
  const plain = stripDcss(text)
  // Replace only a contiguous run so formatted key prefixes and any coloured
  // metadata stay in place when we cannot safely map an entire styled row.
  const row = /^(\s*(?:\S [-+ ] )?)(\S.*?)\s*$/.exec(plain)
  if (!row || !text.includes(row[2])) return text
  const zh = tItem(row[2])
  return zh === row[2] ? text : text.replace(row[2], () => zh)
}

export function describeDisplay(type: string, title: string, body: string) {
  if (!isZh()) return { title, body }
  const plain = stripDcss(title)
  if (type === 'describe-generic') {
    const mutation = localizeMutationDetail(plain, body)
    if (mutation) return mutation
  }
  const zh = type === 'describe-item' ? tItem(plain) : tTitle(plain)
  return { title: plain && zh !== plain ? title.replace(plain, () => zh) : title,
    body: translateBody(zhDescribe(plain, body, type) ?? body) }
}
