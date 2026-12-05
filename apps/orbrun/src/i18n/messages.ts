import { stripDcss } from '../game/dcss-colors'
import { floorObject, isZh, t, tExact, tItem, translateAimLine, translateCombatActor, translateMonsterSpeech, translateStatusWord } from './index'
import { promptText, travelDestinationText } from './prompts'
import { travelChoices } from './branches'
import { formattedLabel, visibleItemName } from './game-display'
import { spellRestriction } from './spell-reasons'

type MessageEdit = { start: number; end: number; zh: string }

function combatActor(raw: string): string | null {
  const alone = /^(you|it|he|she|they|something)$/i.exec(raw)
  if (alone) return ({ you: '你', it: '它', he: '他', she: '她', they: '它们', something: '某个东西' })[alone[1].toLowerCase()]!
  return translateCombatActor(raw)
}

// One message may contain consecutive sentences with independent colours.
// Edit only fully recognized sentences; leave an unknown actor's sentence
// intact and keep the original markup and separators for the translated ones.
function combatMessage(text: string, plain: string, includeMissOnly = false): string | null {
  const hasCore = /\b(?:constrict\w*|free of|probably (?:monsters )?nearby|grabs?)\b/i.test(plain)
  const hasMiss = /\bmiss(?:es)?\b/i.test(plain)
  if (!hasCore && !(includeMissOnly && hasMiss)) return null
  const edits: MessageEdit[] = []
  const punct = (end: string) => end === '!' ? '！' : '。'
  const rules: [RegExp, ((source: string) => string | null)[]][] = [
    [/(?:^|(?<=[.!?]\s))\s*(Zombie hands)( grab )([^.!?\n]+)( from below)(!)/gd,
      [combatActor, () => '从下方抓住了', combatActor, () => '', punct]],
    [/(?:^|(?<=[.!?]\s))\s*([^.!?\n]+?)( grabs? | constricts? )(?!misses?\b)([^.!?\n]+)([.!])/gdi,
      [combatActor, verb => /^ grab/i.test(verb) ? '抓住了' : '缠住了', combatActor, punct]],
    [/(?:^|(?<=[.!?]\s))\s*([^.!?\n]+?)( (?:barely |closely |completely )?miss(?:es)? )([^.!?\n]+)([.!])/gdi,
      [combatActor, verb => /completely/i.test(verb) ? '完全没有击中' : /barely|closely/i.test(verb) ? '险些击中' : '没有击中', combatActor, punct]],
    [/(?:^|(?<=[.!?]\s))\s*([^.!?\n]+?)( (?:is|are) (?:being )?constricted by )([^.!?\n]+)([.!])/gdi,
      [combatActor, () => '被', combatActor, end => '缠住了' + punct(end)]],
    [/(?:^|(?<=[.!?]\s))\s*([^.!?\n]+?)( (?:is|are) (?:being )?constricted)([.!])/gdi,
      [combatActor, () => '被缠住了', punct]],
    [/(?:^|(?<=[.!?]\s))\s*([^.!?\n]+?)( breaks? free of )([^.!?\n]+)([.!])/gdi,
      [combatActor, () => '挣脱了', combatActor, end => '的束缚' + punct(end)]],
    [/(?:^|(?<=[.!?]\s))\s*([^.!?\n]+?)( struggles? to escape constriction)([.!])/gdi,
      [combatActor, () => '试图挣脱束缚', punct]],
    [/(?:^|(?<=[.!?]\s))\s*([^.!?\n]+?)( is probably nearby)([.!])(?:( \(Press )\*t( to temporarily disregard this\.\)))?/gd,
      [combatActor, () => '可能就在附近', punct, () => '（按 ', () => ' 暂时忽略此警告。）']],
    [/(?:^|(?<=[.!?]\s))\s*(There are probably monsters nearby)([.!])(?:( \(Press )\*t( to temporarily disregard this\.\)))?/gd,
      [() => '附近可能有怪物', punct, () => '（按 ', () => ' 暂时忽略此警告。）']],
  ]
  const covered: [number, number][] = []
  for (const [pattern, translations] of rules) {
    for (const match of plain.matchAll(pattern)) {
      const sentence: MessageEdit[] = []
      let resolved = true
      translations.forEach((translate, i) => {
        const range = match.indices?.[i + 1]
        if (!range) return
        const source = match[i + 1]
        const add = (start: number, value: string, zh: string) => {
          if (value !== zh) sentence.push({ start, end: start + value.length, zh })
        }
        if (translate === combatActor) {
          const actor = /^(your |the |an? )?(invisible )?(.+)$/i.exec(source)
          if (actor) {
            const [, article = '', invisible = '', name] = actor
            add(range[0], article, /^your /i.test(article) ? '你的' : '')
            add(range[0] + article.length, invisible, invisible ? '隐形的' : '')
            const properName = /^[A-Z][a-z]+(?: [A-Z][a-z]+)*$/.test(name)
            const actorName = combatActor(name) ?? (properName && (/^your /i.test(article) || invisible || article === '') ? name : null)
            if (actorName === null) resolved = false
            else add(range[0] + article.length + invisible.length, name, actorName)
            return
          }
        }
        const translated = translate(source)
        if (translated === null) resolved = false
        else add(range[0], source, translated)
      })
      if (resolved) {
        edits.push(...sentence)
        if (match.indices?.[0]) covered.push(match.indices[0])
      }
    }
  }
  if (!edits.length) return null
  // Also translate any remaining untouched plain-text sentences in the same message
  // (e.g. "You hit the orc. There are probably monsters nearby.").
  covered.sort((a, b) => a[0] - b[0])
  let cursor = 0
  for (const [start, end] of [...covered, [plain.length, plain.length] as [number, number]]) {
    if (start > cursor) {
      const gap = plain.slice(cursor, start)
      const trimmed = gap.trim()
      if (trimmed && /[A-Za-z]/.test(trimmed)) {
        const zh = t(trimmed)
        if (zh !== trimmed) {
          const lead = gap.length - gap.trimStart().length
          edits.push({ start: cursor + lead, end: cursor + lead + trimmed.length, zh })
        }
      }
    }
    cursor = Math.max(cursor, end)
  }
  return applyMessageEdits(text, edits)
}

function applyMessageEdits(text: string, edits: MessageEdit[]): string {
  edits.sort((a, b) => a.start - b.start)
  let offset = 0
  return text.split(/(<[^>]+>)/).map((run, index) => {
    if (index % 2 || !run) return run
    const start = offset
    offset += run.length
    let cursor = start
    let shown = ''
    for (const edit of edits) {
      const from = Math.max(cursor, edit.start)
      const to = Math.min(offset, edit.end)
      if (from >= to) continue
      shown += run.slice(cursor - start, from - start)
      // Tags within a translated capture stay in order; a tag between
      // captures (e.g. a highlighted actor or shortcut) stays at its boundary.
      const position = (at: number) => Math.round((at - edit.start) * edit.zh.length / (edit.end - edit.start))
      shown += edit.zh.slice(position(from), position(to))
      cursor = to
    }
    return shown + run.slice(cursor - start)
  }).join('')
}

function immolationMessage(text: string, plain: string): string | null {
  // The engine's current wording omits “quickly”. Match the complete line
  // before generic combat suffixes can translate just “dissipates.”
  const match = /^\s*(The air around you briefly surges with heat,)( but it )(quickly )?(dissipates\.)(?: (x)\d+)?\s*$/d.exec(plain)
  if (!match) return null
  const translated = ['你周围的空气骤然一热，', '但热浪', '很快', '消散了。', '×']
  const edits: MessageEdit[] = []
  translated.forEach((zh, i) => {
    const span = match.indices?.[i + 1]
    if (span) edits.push({ start: span[0], end: span[1], zh })
  })
  return applyMessageEdits(text, edits)
}

function displayFloorList(text: string): string | null {
  // items.cc emits the named contents of a floor stack as a separate
  // message, joined by "; ", with a colour run for each item.
  const parts = text.split('; ')
  if (parts.length < 2) return null
  const names = parts.map(part => stripDcss(part).trim())
  if (!names.every(name => /^(?:an?|the|some|\d+|[+-]\d+)\s+\S/i.test(name) && !/[.!?](?:\s|$)/.test(name))) return null
  const translated = names.map(tItem)
  if (translated.every((name, i) => name === names[i])) return null

  return parts.map((part, i) => {
    if (translated[i] === names[i]) return part
    // Replace the text at the first visible run and keep the colour switches
    // in place, including ones that restore the colour for the next item.
    let inserted = false
    return part.split(/(<\/?[a-z]+>)/i).map((run, index) => {
      if (index % 2) return run
      if (inserted || !run.trim()) return ''
      inserted = true
      return translated[i]
    }).join('')
  }).join('；')
}

/** Translate the whole message before colour spans split it into fragments. */
export function displayMessageLine(text: string): string {
  if (!isZh()) return text
  const floorList = displayFloorList(text)
  if (floorList !== null) return floorList
  if (/<[^>]+>/.test(text)) {
    const exactStyled = tExact(text.trim())
    if (exactStyled !== text.trim()) return exactStyled
  }
  const plain = stripDcss(text)
  if (/^\s*\([A-Za-z0-9!]\)[ \t]+/.test(plain)) {
    const edits: MessageEdit[] = []
    let offset = 0
    for (const row of plain.split('\n')) {
      for (const choice of travelChoices(row)) {
        const zh = travelDestinationText(choice[2])
        const [start, end] = choice.indices![2]
        if (zh !== choice[2]) edits.push({ start: offset + start, end: offset + end, zh })
      }
      offset += row.length + 1
    }
    if (edits.length) return applyMessageEdits(text, edits)
  }
  const speechStyle = /^(\s*<((?:bg:)?[a-z]+)>)([^<>]*)(<\/\2>\s*)$/i.exec(text)
  const speech = translateMonsterSpeech((speechStyle?.[3] ?? text).trim())
  if (speech) return speechStyle ? `${speechStyle[1]}${speech}${speechStyle[4]}` : speech
  const immolation = immolationMessage(text, plain)
  if (immolation !== null) return immolation
  const combat = combatMessage(text, plain)
  if (combat !== null) return combat
  const ribbonLine = plain.trim() === 'The ribbon worm expels a string of sticky webbing.'
  if (ribbonLine) {
    const outer = /^(\s*<([a-z]+)>)[\s\S]*?(<\/\2>\s*)$/i.exec(text)
    return outer ? `${outer[1]}带状虫喷出一缕黏网。${outer[3]}` : '带状虫喷出一缕黏网。'
  }
  if (!/<[^>]+>/.test(text) || /^\s*(?:Where to\?|What level of )/.test(plain) || /\?\s*(?:\([yYnN]\/[yYnN]\))?\s*$/.test(plain)) {
    const question = plain.trim()
    const prompt = promptText(question)
    if (prompt !== question) {
      const start = plain.length - plain.trimStart().length
      return applyMessageEdits(text, [{ start, end: start + question.length, zh: prompt }])
    }
  }
  const exactPlain = tExact(plain.trim())
  if (exactPlain !== plain.trim() && (!/<[^>]+>/.test(text) || plain.trim() === 'Even you can\'t go there right now. Sorry!')) return exactPlain
  const spell = spellRestriction(plain, t)
  if (spell) {
    const shown = formattedLabel(text, () => spell, plain.trim())
    if (shown !== text) return shown
  }
  // item-use.cc and items.cc print old slot -> inventory slot - visible name.
  const reassigned = /^(\s*[A-Za-z] -> [A-Za-z] - )(.+?)\s*$/.exec(plain)
  if (reassigned) return formattedLabel(text, visibleItemName, reassigned[2])
  const parts = text.split(/(<\/?(?:bg:)?[a-z]+>)/i)
  if (plain.trim() === 'Press ? for a list of commands and other information.' && parts.includes('?')) {
    return parts.map((part, i) => i % 2 ? part : part
      .replace('Press ', '按 ')
      .replace(' for a list of commands and other information.', ' 查看指令列表及其他信息。')).join('')
  }
  if (plain.trim() === 't - Shout!  Anything else - Cancel.') {
    return parts.map((part, i) => i % 2 ? part : part.replace('t - Shout!', 't - 大喊！').replace('Anything else - Cancel.', '其他键 - 取消。')).join('')
  }
  if (plain.trim() === '(press Y on the ability menu to convert to Beogh)' && parts.includes('a') && parts.includes('Y')) {
    return parts.map((part, i) => i % 2 ? part : part.replace('(press ', '（按 ').replace(' on the ', ' 改信贝奥格，需先打开能力菜单（').replace('bility menu to convert to Beogh)', '））')).join('')
  }
  // Engine floor summaries colour each visible object independently. Preserve
  // those colours, even when we can only translate the surrounding copy.
  if (/^(?:Found|You see here) .+\.$/.test(plain) && parts.filter((_, i) => i % 2 === 0).filter(p => p.trim()).length > 1) {
    return parts.map((part, i) => {
      if (i % 2 || !part.trim()) return part
      const head = /^(Found|You see here) /.exec(part)
      const label = head ? (head[1] === 'Found' ? '发现了' : '你在这里看到') : ''
      const objects = head ? part.slice(head[0].length) : part
      return label + objects.split(/((?<!\{[^}]*)(?:,\s*(?:and\s+)?|\s+and\s+(?=(?:an?|the|\d+)\s)|^\s*and\s+|\s+and\s*$)|\.$)/).map((segment, j) => {
        if (j % 2) return segment === '.' ? '。' : '、'
        return segment.trim() ? floorObject(segment.trim()) : segment
      }).join('')
    }).join('')
  }
  if (plain === 'Deactivating autopickup; reactivate with Ctrl-A.' && parts.includes('Ctrl-A')) {
    return parts.map((part, i) => i % 2 ? part : part
      .replace('Deactivating autopickup; reactivate with ', '已关闭自动拾取。按 ')
      .replace(/^\.$/, ' 重新开启。')).join('')
  }
  const dotActions = new Map([
    [' to intensify the flame waves.)', ' 增强火焰波。）'],
    [' to continue winding your bee.)', ' 继续给发条蜂上弦。）'],
  ])
  const dotAction = /^\(Press \.( to .+\)\s*)$/.exec(plain)
  const dotCopy = dotAction && dotActions.get(dotAction[1].trimEnd())
  if (dotCopy && parts.includes('.')) {
    return parts.map((part, i) => i % 2 ? part : part
      .replace('(Press ', '（按 ')
      .replace(dotAction[1].trimEnd(), dotCopy)).join('')
  }
  const simpleAim = /^(Aiming|Casting): (.+)$/.exec(plain)
  if (simpleAim && parts.some((part, i) => i % 2 === 0 && part.trim() === simpleAim[2])) {
    const action = t(simpleAim[2])
    if (action !== simpleAim[2]) return parts.map((part, i) => i % 2 ? part : part.trim() === simpleAim[2]
      ? part.replace(simpleAim[2], () => action) : part.trim() === `${simpleAim[1]}:` ? part.replace(`${simpleAim[1]}:`, simpleAim[1] === 'Aiming' ? '瞄准：' : '施法：') : part).join('')
  }
  if (/^The spell is (?:quite|extremely) dangerous to miscast \(\d+% risk of failure\)! Continue anyway\?\s*$/.test(plain)) {
    return parts.map((part, i) => i % 2 ? part : part
      .replace('The spell is quite dangerous to miscast (', '此法术施放失败时相当危险（失败率 ')
      .replace('The spell is extremely dangerous to miscast (', '此法术施放失败时极度危险（失败率 ')
      .replace(' risk of failure)! Continue anyway?', '）！仍要继续吗？')).join('')
  }
  const forcedCast = plain === "You can't see any susceptible monsters within range! (Use Z to cast anyway.)"
  if (forcedCast && parts.some((part, i) => i % 2 === 0 && part === 'Z')) {
    return parts.map((part, i) => i % 2 ? part : part
      .replace("You can't see any susceptible monsters within range! (Use ", '射程内看不到可受影响的怪物！（按 ')
      .replace(' to cast anyway.)', ' 强制施法。）')).join('')
  }
  if (/^Press: \? - help, [^,\n]+ - select action(?:, [^,\n]+ or [^,\n]+ - cycle)?\s+(?:Shift-Dir - straight line|Dir - move target|Dir - look around, f - activate)$/.test(plain.trim())) {
    return parts.map((part, i) => i % 2 ? part : part.replace('Press: ', '按键：')
      .replace(' - help, ', ' - 帮助，').replace(/ - select action(?:, )?/, action => action.endsWith(', ') ? ' - 选择动作，' : ' - 选择动作')
      .replace(' or ', ' 或 ')
      .replace(' - cycle', ' - 切换').replace('Shift-Dir - straight line', 'Shift + 方向键 - 直线瞄准')
      .replace('Dir - move target', '方向键 - 移动准星')
      .replace('Dir - look around, f - activate', '方向键 - 环顾，f - 激活')).join('')
  }
  const fire = /^Fire: ([a-zA-Z]\) .+)$/.exec(plain)
  if (fire) {
    const weapon = tItem(fire[1].slice(3))
    if (weapon !== fire[1].slice(3)) return parts.map((part, i) => i % 2 ? part : part.replace(plain, () => `射击：${fire[1].slice(0, 3)}${weapon}`)).join('')
  }
  const aim = /^(Aim|Confirm quaff|Heal|Fragment what \(e\.g\. wall or brittle monster\)\?): (.+)$/.exec(plain)
  if (aim && parts.some((part, i) => i % 2 === 0 && part.trim() === `${aim[1]}:`)) {
    const label = aim[1] === 'Aim' ? '瞄准：' : aim[1] === 'Confirm quaff' ? '确认饮用：' : aim[1] === 'Heal' ? '治疗：' : '要击碎什么？（例如墙壁或易碎的怪物）：'
    let core = true
    const shown = parts.map((part, i) => {
      if (i % 2 || !part.trim()) return part
      if (part.trim() === `${aim[1]}:`) return part.replace(`${aim[1]}:`, label)
      if (core) {
        core = false
        if (part.trim() === aim[2]) return part.replace(aim[2], () => translateAimLine(`Aim: ${aim[2]}`)?.slice(3) ?? aim[2])
        const statusAt = part.lastIndexOf('(')
        if (statusAt > 0) {
          const head = part.slice(0, statusAt).trimEnd()
          return (translateAimLine(`Aim: ${head}`)?.slice(3) ?? head) + '（' + localizeTargetStatus(part.slice(statusAt + 1))
        }
      }
      return localizeTargetStatus(part)
    })
    return shown.join('')
  }
  const cast = /^(Casting|Aiming): (.+?) \((.+?); (\d+)% risk of failure\)$/.exec(plain)
  if (cast) {
    const spell = t(cast[2])
    const risk = new Map([['safe', '安全'], ['mildly dangerous', '稍有危险'], ['dangerous', '危险'], ['quite dangerous', '相当危险'], ['extremely dangerous', '极度危险']]).get(cast[3])
    if (spell !== cast[2] && risk) {
      const substitutions = new Map([[`${cast[1]}:`, cast[1] === 'Casting' ? '施法：' : '瞄准：'], [cast[2], spell], [cast[3], risk], ['(', '（'], [';', '；'], ['risk of failure)', '失败率）']])
      const seen = new Set<string>()
      const result = parts.map((part, i) => {
        const key = part.trim()
        const zh = substitutions.get(key)
        if (i % 2 || !zh) return part
        seen.add(key)
        return part.replace(key, () => zh)
      })
      if (seen.size === substitutions.size) return result.join('')
    }
  }
  let complete = true
  const result = parts.map((part, i) => {
    if (i % 2 || !/[A-Za-z]/.test(part)) return part
    const source = part.trim()
    if (/^x\d+;?$/.test(source)) return part.replace(source, source.replace('x', '×'))
    const zh = promptText(source)
    if (zh === source) complete = false
    return part.replace(source, () => zh)
  })
  // Each independently translated run stays in its source colour. If an
  // inline colour splits an unrecognized phrase, keep that line unchanged.
  if (complete) return result.join('')
  const missCombat = combatMessage(text, plain, true)
  if (missCombat !== null) return missCombat
  const whole = t(plain.trim())
  if (whole === plain.trim()) return text
  // Preserve multi-tag or bg: outer wrappers when there is no interior tag split,
  // or paired outer tags such as <bg:blue>...</bg:blue> / <red>...</red>.
  const outerSingle = /^(\s*(?:<(?:bg:)?[a-z]+>)+)([^<>]+)((?:<\/?(?:bg:)?[a-z]+>)*\s*)$/i.exec(text)
  if (outerSingle) return `${outerSingle[1]}${whole}${outerSingle[3]}`
  const outerPaired = /^(\s*<((?:bg:)?[a-z]+)>)[\s\S]*?(<\/\2>\s*)$/i.exec(text)
  if (outerPaired) return `${outerPaired[1]}${whole}${outerPaired[3]}`
  return text
}

function localizeTargetStatus(part: string): string {
  return part.replace(/[^,()]+|[,()]/g, token => token === ',' ? '，' : token === ')' ? '）' : token === '(' ? '（' : translateStatusWord(token))
}

/** Stock DCSS game messages only; unknown channels and launcher text stay raw. */
export function isGameTextChannel(channel?: number): boolean {
  // mpr.h (0.34.1): exclude diagnostics (25) and dgamelaunch messages (32).
  return channel !== undefined && Number.isInteger(channel) && channel >= 0 && channel <= 34 && channel !== 25 && channel !== 32
}

export function gameMessageText(text: string, channel?: number): string {
  return isGameTextChannel(channel) ? displayMessageLine(text) : text
}

export function translateMessageHistory(text: string): string {
  if (!isZh()) return text
  // message.cc adds one prefix glyph to each row in replay_messages. It
  // can be in a separate colour run, even when the glyph is just a space.
  return text.split('\n').map((line) => {
    const prefix = /^(?:<\/?[a-z]+>)*[_ ]/i.exec(line)?.[0] ?? ''
    return prefix + displayMessageLine(line.slice(prefix.length))
  }).join('\n')
}
