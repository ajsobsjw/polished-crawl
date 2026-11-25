import { stripDcss } from '../game/dcss-colors'
import { isZh, t, tItem, translateAimLine, translateStatusWord } from './index'
import { promptText } from './prompts'

function displayFloorList(text: string): string | null {
  // items.cc emits the named contents of a floor stack as a separate
  // message, joined by "; ", with a colour run for each item.
  const parts = text.split('; ')
  if (parts.length < 2) return null
  const names = parts.map(part => stripDcss(part).trim())
  if (!names.every(name => /^(?:an?|the|some|\d+)\s+\S/i.test(name))) return null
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
  const plain = stripDcss(text)
  const parts = text.split(/(<\/?(?:bg:)?[a-z]+>)/i)
  const simpleAim = /^(Aiming|Casting): (.+)$/.exec(plain)
  if (simpleAim && parts.some((part, i) => i % 2 === 0 && part.trim() === simpleAim[2])) {
    const action = t(simpleAim[2])
    if (action !== simpleAim[2]) return parts.map((part, i) => i % 2 ? part : part.trim() === simpleAim[2]
      ? part.replace(simpleAim[2], () => action) : part.trim() === `${simpleAim[1]}:` ? part.replace(`${simpleAim[1]}:`, simpleAim[1] === 'Aiming' ? '瞄准：' : '施法：') : part).join('')
  }
  if (/^The spell is quite dangerous to miscast \(\d+% risk of failure\)! Continue anyway\?\s*$/.test(plain)) {
    return parts.map((part, i) => i % 2 ? part : part
      .replace('The spell is quite dangerous to miscast (', '此法术施放失败时相当危险（失败率 ')
      .replace(' risk of failure)! Continue anyway?', '）！仍要继续吗？')).join('')
  }
  const forcedCast = plain === "You can't see any susceptible monsters within range! (Use Z to cast anyway.)"
  if (forcedCast && parts.some((part, i) => i % 2 === 0 && part === 'Z')) {
    return parts.map((part, i) => i % 2 ? part : part
      .replace("You can't see any susceptible monsters within range! (Use ", '射程内看不到可受影响的怪物！（按 ')
      .replace(' to cast anyway.)', ' 强制施法。）')).join('')
  }
  if (plain === 'Press: ? - help, Q - select action, ( or ) - cycle\nShift-Dir - straight line') {
    return parts.map((part, i) => i % 2 ? part : part.replace('Press: ? - help, ', '按键：? - 帮助，')
      .replace(' - select action, ', ' - 选择动作，').replace(' or ', ' 或 ')
      .replace(' - cycle', ' - 切换').replace('Shift-Dir - straight line', 'Shift + 方向键 - 直线瞄准')).join('')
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
        const prefix = /^(.+?)\s*\(\s*$/.exec(part)
        if (prefix) return (translateAimLine(`Aim: ${prefix[1]}`)?.slice(3) ?? prefix[1]) + '（'
      }
      return part.replace(/[^,()]+|[,()]/g, token => token === ',' ? '，' : token === ')' ? '）' : token === '(' ? '（' : translateStatusWord(token))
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
  return complete ? result.join('') : text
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
