import { isZh, t, tTitle } from './index'

const labels = new Map([
  ['Yes', '是'], ['No', '否'], ['Cancel', '取消'], ['Confirm', '确认'],
  ['(S)trength', '(S) 力量'], ['(I)ntelligence', '(I) 智力'], ['(D)exterity', '(D) 敏捷'],
  ['Are you sure you want to leave the Dungeon?', '确定要离开地牢吗？'],
  ['Are you sure you want to abandon this character and quit the game?', '确定要放弃当前角色并退出游戏吗？'],
  ['Please answer Yes or No.', '请选择「是」或「否」。'],
  ['Really attack?', '确定要攻击吗？'],
  ['Really target yourself?', '确定要以自己为目标吗？'],
  ['Are you sure you want to fizzle?', '确定要让这次施放落空吗？'],
  ['Save game and exit?', '保存游戏并退出吗？'],
  ['Really walk into a travel-excluded area?', '确定要走进自动旅行的禁行区域吗？'],
  ['Are you sure you want to leave the Dungeon? This will make you lose the game!', '确定要离开地牢吗？离开将输掉这局游戏！'],
  ['Press Esc to close, arrows/pgup/pgdn to scroll.', '按 Esc 关闭；按方向键、PgUp 或 PgDn 滚动。'],
  ['That beam is likely to hit you. Continue anyway?', '这道射线很可能击中你。仍要继续吗？'],
  ["You can't see any susceptible monsters within range! (Use Z to cast anyway.)", '射程内看不到可受影响的怪物！（按 Z 强制施法。）'],
  ['Aim the phial where?', '要将水瓶瞄准哪里？'],
  ['Increase (S)trength, (I)ntelligence, or (D)exterity?', '要提升力量 (S)、智力 (I)，还是敏捷 (D)？'],
  ['Your frozen ramparts will break if you move. Continue?', '移动会打破你的冰封壁垒。继续吗？'],
  ['Really hailstorm near your ice beast and hoarfrost cannons?', '确定要在你的冰兽和白霜炮附近施放冰雹风暴吗？'],
  ['Confirm with . or Enter, or press ? or * to list all spells.', '按 . 或 Enter 确认；按 ? 或 * 列出所有法术。'],
  ['Press: ? - help, Shift-Dir - straight line', '按键：? - 帮助，Shift + 方向键 - 直线瞄准'],
  ['Press: ? - help, Dir - look around, f - activate', '按键：? - 帮助，方向键 - 环顾，f - 激活'],
  ['Press: ? - help, Dir - move target', '按键：? - 帮助，方向键 - 移动准星'],
  ['Press: ? - help, . - travel', '按键：? - 帮助，. - 前往'],
  ['Press: ? - help, . - travel, g - get item', '按键：? - 帮助，. - 前往，g - 拾取物品'],
  ['Press: ? - help, v - describe, . - travel', '按键：? - 帮助，v - 描述，. - 前往'],
  ['Press: ? - help, v - describe, . - travel, g - get item', '按键：? - 帮助，v - 描述，. - 前往，g - 拾取物品'],
  ['Press: ? - help, Q - select action, ( or ) - cycle', '按键：? - 帮助，Q - 选择动作，( 或 ) - 切换'],
  ['Shift-Dir - straight line', 'Shift + 方向键 - 直线瞄准'],
  ['Search for what [Enter for "."]?', '要搜索什么？[按 Enter 搜索「.」]'],
  ['What level of the Vaults? (default 1, ? - help)', '要前往宝库的哪一层？（默认 1，? - 帮助）'],
])

/** Presentation only: option labels and key extraction must use the original prompt. */
export function promptText(text: string): string {
  if (!isZh()) return text
  const exact = labels.get(text)
  if (exact) return exact
  const suffix = /^(.*?)(\s+\([yYnN]\/[yYnN]\))$/.exec(text)
  if (suffix) return promptText(suffix[1]) + suffix[2]
  const purchase = /^Purchase items for (\d+) gold\?$/.exec(text)
  if (purchase) return `花费 ${purchase[1]} 金币购买这些物品吗？`
  const attrs = /^Your base attributes are Str (\d+), Int (\d+), Dex (\d+)\.$/.exec(text)
  if (attrs) return `你的基础属性：力量 ${attrs[1]}，智力 ${attrs[2]}，敏捷 ${attrs[3]}。`
  const translated = t(text)
  return translated === text ? tTitle(text) : translated
}
