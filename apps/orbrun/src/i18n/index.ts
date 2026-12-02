// Display-only localization layer.
//
// Contract (do not break it):
//   * Nothing the game parses may pass through here. Views keep raw English in
//     their models; only what is about to be written to the DOM is translated.
//   * A lookup that is not confident returns the input unchanged — half a
//     translated sentence is worse than an English one. Templates whose
//     captures stay English are rejected as a whole, and compound lines are
//     translated only when every sentence matches.
//   * Switching back to English reloads the views from the original data.

import { compileDict, fill, lookup, type Matcher } from './translate'
import { translateItem, translateScroll } from './items'
import { matchTitle } from './titles'
import { UI_ZH } from './ui-zh'
import { SUPP_ZH } from './supp-zh'
import { ABILITY_NAMES, ITEM_NAMES, MONSTER_NAMES, featureName } from './names-zh'
import { MANUAL_NAMES } from './manual-zh'
import { previewNames } from './preview-content'
import { noteMiss } from './miss-log'
import { knownMonsterTitle } from './monster-detail'
import { divineEffectMessage } from './gods'

export type Lang = 'zh' | 'en'

export const LANG_CHANGED_EVENT = 'polished-crawl:lang-changed'
const LANG_KEY = 'polished-crawl:language'

export const IS_TEST =
  typeof import.meta !== 'undefined' &&
  (import.meta as unknown as { env?: { MODE?: string } }).env?.MODE === 'test'

let lang: Lang = (() => {
  if (IS_TEST) return 'en'
  // Escape hatch for debugging: ?no-i18n=1 renders the app exactly as English.
  try {
    if (new URLSearchParams(window.location.search).has('no-i18n')) return 'en'
  } catch { /* no window */ }
  try { if (localStorage.getItem(LANG_KEY) === 'en') return 'en' } catch { /* storage unavailable */ }
  return 'zh'
})()
let matcher: Matcher | null = null
let loading: Promise<void> | null = null
const cache = new Map<string, string | null>()
const CACHE_MAX = 4000

export function getLang(): Lang {
  return lang
}

export function isZh(): boolean {
  return lang === 'zh'
}

/** Load the dictionary (only when Chinese is on). Safe to call repeatedly. */
export function loadDict(): Promise<void> {
  if (matcher) return Promise.resolve()
  if (!loading) {
    loading = import('./data/zh.json').then((mod) => {
      const raw = (mod.default ?? mod) as { entries: Record<string, string> }
      // Supplements fill the gaps the engine dictionary leaves (menu category
      // words, prompt questions, common item nouns). The engine's own
      // translation always wins.
      const merged = new Map(Object.entries(SUPP_ZH))
      // Curated names the engine dictionary lacks (monster types, item bases,
      // abilities); the engine entry still wins where both exist.
      for (const table of [MONSTER_NAMES, ITEM_NAMES, ABILITY_NAMES, MANUAL_NAMES, previewNames]) {
        for (const [k, v] of Object.entries(table)) if (!merged.has(k)) merged.set(k, v)
      }
      const COUNT = /%[-+ 0#]*\d*(?:\.\d+)?[sdxc]/g
      for (const [k, v] of Object.entries(raw.entries)) {
        // Engine templates with three or more slots are built for the engine's
        // own argument order (actor, verb, target). Filling them from a client
        // that only sees the final sentence produces "The牦牛了gores you" —
        // unusable. Only our hand-written supplements may use three slots.
        const slots = (k.match(COUNT) ?? []).length
        if (slots > 2) continue
        merged.set(k, v)
      }
      // Gameplay wording overrides for entries whose generated catalogue uses
      // an unsuitable literal rendering in the message log.
      merged.set('You already know that spell!', '你已经掌握那个法术了！')
      matcher = compileDict(merged)
    })
  }
  return loading
}

export async function initI18n(): Promise<void> {
  if (lang === 'zh') {
    try {
      await loadDict()
      const { loadDescript } = await import('./describe')
      await loadDescript()
    } catch (error) {
      // A stale bundle or missing dictionary must not prevent offline play.
      console.warn('Could not load Chinese localization; using English.', error)
      lang = 'en'
    }
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'
    document.documentElement.translate = false
  }
}

export async function setLang(next: Lang): Promise<void> {
  if (next === lang) return
  if (next === 'zh') {
    await loadDict()
    // The describe dictionary is lazy-loaded in main.ts; a switch from English
    // must load it too, or prose stays English until reload.
    const { loadDescript } = await import('./describe')
    await loadDescript()
  }
  lang = next
  try { localStorage.setItem(LANG_KEY, next) } catch { /* storage unavailable */ }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = next === 'zh' ? 'zh-CN' : 'en'
    document.documentElement.translate = false
  }
  // Cached lookups may predate the describe table; drop them after loading.
  cache.clear()
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(LANG_CHANGED_EVENT))
}

/** Translate a captured %s: names inside sentences ("You see a +0 sling."). */
const PRONOUNS: Record<string, string> = {
  you: '你', your: '你的', yours: '你的', yourself: '你自己',
  me: '我', my: '我的', 'the player': '玩家',
}

const STATUS_WORDS: Record<string, string> = {
  'asleep': '沉睡', 'heavily wounded': '重伤', 'lightly wounded': '轻伤',
  'moderately wounded': '中伤', 'severely wounded': '严重受伤', 'almost dead': '濒死',
  'constricting you': '正在缠绕你', 'slow': '迟缓', 'very slow': '极慢',
  'fast': '很快', 'strong': '强壮', 'wandering': '游荡中',
  "hasn't noticed you": '尚未发现你',
  'quivering stones': '备有石头', 'fleeing': '逃跑中', 'confused': '混乱',
  'invulnerable': '无敌', 'invisible': '隐形', 'berserk': '狂暴',
  'ally target': '盟友目标', 'summoned': '召唤物', 'friendly': '友好',
  'will become unable to see you': '将无法看见你', 'catching its breath': '正在喘息',
  'magical condensation': '魔法凝结', 'black smoke': '黑烟', 'umbra': '幽影',
  'dormant': '休眠', 'almost destroyed': '几近损毁', 'heavily damaged': '严重受损',
  'moderately damaged': '中度受损', 'lightly damaged': '轻度受损',
  'drained': '活力流失', 'heavily drained': '活力严重流失', 'silenced': '沉默',
  'salt': '盐', 'water': '水中', 'lava': '岩浆中',
}

export function translateStatusWord(word: string): string {
  const w = word.trim()
  const direct = STATUS_WORDS[w.toLowerCase()]
  if (direct) return direct
  const hit = /^(\d+)% to hit$/.exec(w)
  if (hit) return `命中率 ${hit[1]}%`
  const affect = /^chance to affect:\s*(\d+)%$/i.exec(w)
  if (affect) return `影响几率 ${affect[1]}%`
  const pacify = /^chance to pacify:\s*(\d+)%$/i.exec(w)
  if (pacify) return `安抚几率 ${pacify[1]}%`
  const space = /^empty space bonus: (\d+\/\d+)$/.exec(w)
  if (space) return `空地加成：${space[1]}`
  const constricted = /^constricted by (.+)$/.exec(w)
  if (constricted) return `被${translateCapture(constricted[1])}缠住`
  return w
}

function translateCapture(raw: string): string {
  if (!matcher) return raw
  const trimmed = raw.trim()
  if (!trimmed || !/[A-Za-z]/.test(trimmed)) return raw
  const unique = knownMonsterTitle(trimmed)
  if (unique) return unique
  const pronoun = PRONOUNS[trimmed.toLowerCase()]
  if (pronoun) return pronoun
  const playerGhost = /^(.+?)['’]s ghost$/.exec(trimmed)
  if (playerGhost) return `${playerGhost[1]}的幽魂`
  // "a kobold, wielding a whip and quivering stones": quivered ammo, not a
  // sling. Translate whatever ammo noun follows "quivering".
  const andQuivering = /^(.*?)\s+and\s+quivering\s+(.+)$/i.exec(trimmed)
  if (andQuivering) {
    return `${translateCapture(andQuivering[1])}，并备有${translateCapture(andQuivering[2])}`
  }
  // "your ice beast" → 你的冰兽
  const poss = /^your\s+(.+)$/i.exec(trimmed)
  if (poss) {
    const inner = translateCapture(poss[1])
    if (inner !== poss[1]) return `你的${inner}`
  }
  // "a gnoll, wielding a +0 spear": translate the parts around the comma.
  if (trimmed.includes(', ')) {
    const pieces = trimmed.split(/,\s+/)
    return pieces.map((p) => translateCapture(p)).join('，')
  }
  const status = trimmed.toLowerCase()
  if (STATUS_WORDS[status]) return STATUS_WORDS[status]
  // "wielding a +0 dagger" with no actor in front (aim rows).
  const leadVerb = /^(wielding|wearing|carrying|quivering)\s+(.+)$/i.exec(trimmed)
  if (leadVerb) {
    const map: Record<string, string> = {
      wielding: '手持', wearing: '身穿', carrying: '携带', quivering: '备有',
    }
    const next = /^(.+?) and (.+)$/.exec(leadVerb[2])
    if (next && /^(?:wielding|wearing|carrying|quivering)\b/.test(next[2])) {
      return `${map[leadVerb[1].toLowerCase()]}${translateCapture(next[1])}，${translateCapture(next[2])}`
    }
    return `${map[leadVerb[1].toLowerCase()]}${translateCapture(leadVerb[2])}`
  }
  // "wielding a +0 dagger"
  const verb = /^(.*?)\s+(wielding|wearing|carrying|quivering)\s+(.+)$/i.exec(trimmed)
  if (verb) {
    const who = translateCapture(verb[1])
    const what = translateCapture(verb[3])
    const map: Record<string, string> = {
      wielding: '手持', wearing: '身穿', carrying: '携带', quivering: '备有',
    }
    return `${who}${map[verb[2].toLowerCase()]}${what}`
  }
  // "a goblin, X and Y" where Y starts with another verb.
  const andVerb = /^(.*?)\s+and\s+((?:wielding|wearing|carrying|quivering)\b.*)$/i.exec(trimmed)
  if (andVerb) {
    return `${translateCapture(andVerb[1])}，${translateCapture(andVerb[2])}`
  }
  // "armour, conjurations and earth magic" — a list of known skill nouns.
  if (/,\s*|\s+and\s+/.test(trimmed)) {
    const pieces = trimmed.split(/,\s*|\s+and\s+/).filter(Boolean)
    const zh = pieces.map((p) => translateCapture(p))
    if (zh.length > 1 && zh.every((z, i) => z !== pieces[i])) {
      return `${zh.slice(0, -1).join('、')}与${zh[zh.length - 1]}`
    }
  }
  const noArticle = trimmed.replace(/^(?:a|an|the|some)\s+/i, '')
  const pairOfWeapons = /^two ([+-]\d+ .+?)s$/.exec(noArticle)
  if (pairOfWeapons) {
    const name = translateItem(matcher, pairOfWeapons[1]) ?? translateItem(matcher, `${pairOfWeapons[1]}e`)
    if (name) return `两把${name}`
  }
  const hydra = /^(one|two|three|four|five|six|seven|eight|nine|ten|\d+)-headed hydra$/i.exec(noArticle)
  if (hydra) return `${floorNumbers.get(hydra[1].toLowerCase()) ?? hydra[1]} 头多头蛇`
  const spectral = /^spectral (.+)$/i.exec(noArticle)
  if (spectral) {
    const name = translateCapture(spectral[1])
    if (name !== spectral[1]) return `幽灵${name}`
  }
  const dancing = /^dancing (\+\d+ .+)$/i.exec(noArticle)
  if (dancing) {
    const weapon = translateItem(matcher, dancing[1])
    if (weapon && weapon !== dancing[1]) return `舞动的${weapon}`
  }
  const derivative = /^(.+?) (simulacrum|corpse|zombie|skeleton|spectre)$/i.exec(noArticle)
  if (derivative) {
    const base = translateCapture(derivative[1])
    if (base !== derivative[1]) {
      const form = derivative[2].toLowerCase()
      if (form === 'simulacrum') return `${base}的冰雕复制体`
      if (form === 'corpse') return `${base}的尸体`
      if (form === 'zombie') return `${base}僵尸`
      if (form === 'skeleton') return `${base}骷髅`
      return `${base}的幽魂`
    }
  }
  // Dungeon features ("a stone staircase leading down") have their own grammar.
  const feat = featureName(trimmed)
  if (feat && feat !== trimmed) return feat
  const cap = noArticle.charAt(0).toUpperCase() + noArticle.slice(1)
  const title = noArticle.replace(/\b[a-z]/g, (c) => c.toUpperCase())
  const lower = noArticle.toLowerCase()
  const noun = lookup(matcher, noArticle, {}) ?? lookup(matcher, cap, {})
    ?? lookup(matcher, title, {}) ?? lookup(matcher, lower, {})
  if (noun && noun.out !== noArticle) return noun.out
  const item = translateItem(matcher, noArticle) ?? translateItem(matcher, cap)
    ?? translateItem(matcher, lower)
  if (item && item !== noArticle) return item
  return raw
}

const VERB_ZH: Record<string, string> = {
  bites: '咬了', bite: '咬了', claws: '抓伤了', claw: '抓伤了',
  stings: '蜇了', sting: '蜇了', gores: '用角顶了', gore: '用角顶了',
  kicks: '踢了', kick: '踢了', headbutts: '用头撞了', headbutt: '用头撞了',
  tramples: '踩踏了', trample: '踩踏了', 'trunk-slaps': '用鼻子抽打了',
  drains: '吸取了', drain: '吸取了', constricts: '缠绕着', constrict: '缠绕着',
  grabs: '抓住了', grab: '抓住了', hits: '击中了', hit: '击中了',
  misses: '没有击中', miss: '没有击中', pecks: '啄了', peck: '啄了',
  engulfs: '吞没了', engulf: '吞没了',
  slashes: '砍了', slash: '砍了', stabs: '刺了', stab: '刺了',
  cuts: '割了', cut: '割了', chops: '劈了', chop: '劈了',
  crushes: '压碎了', crush: '压碎了', bludgeons: '重击了', bludgeon: '重击了',
  pierces: '刺穿了', pierce: '刺穿了', impales: '贯穿了', impale: '贯穿了',
  mauls: '撕咬了', maul: '撕咬了', rends: '撕扯了', rend: '撕扯了',
  tears: '撕开了', tear: '撕开了', rips: '撕裂了', rip: '撕裂了',
  smashes: '砸碎了', smash: '砸碎了', strikes: '打击了', strike: '打击了',
  punches: '揍了', punch: '揍了', zaps: '电击了', zap: '电击了',
  squeezes: '挤压了', squeeze: '挤压了', buffets: '拍打了', buffet: '拍打了',
  whips: '鞭打了', whip: '鞭打了', lashes: '抽打了', lash: '抽打了',
  butts: '顶了', butt: '顶了', gnaws: '啃咬了', gnaw: '啃咬了',
  nibbles: '轻咬了', nibble: '轻咬了', blasts: '轰击了', blast: '轰击了',
  puncture: '刺穿了', punctures: '刺穿了', bash: '猛击了', bashes: '猛击了',
  'clumsily bash': '笨拙地撞击了', 'tail-slap': '用尾巴拍击了', 'tail-slaps': '用尾巴拍击了',
  burn: '灼烧了', burns: '灼烧了', shock: '电击了', shocks: '电击了', melt: '熔化了', melts: '熔化了',
  'tentacle-slap': '用触手拍击了', 'tentacle-slaps': '用触手拍击了',
  touches: '触碰了', touch: '触碰了',
  carve: '砍进了', dice: '切碎了', slice: '切割了', fracture: '击裂了', shave: '削伤了',
  thump: '捶了', sock: '猛揍了', shatter: '击碎了', splatter: '打得飞溅',
  flog: '鞭打了', flagellate: '鞭笞了', thrash: '痛打了', scratch: '抓伤了',
  mangle: '撕烂了', eviscerate: '剖开了', batter: '猛击了', pummel: '连击了',
  squash: '压扁了', beat: '殴打了',
}

const explorationCopy = new Map([
  ['...but it dissipates before reaching you.', '……但它还没到你身边就消散了。'],
  ['A web moves frantically as something is caught in it!', '有什么东西被蛛网缠住了，蛛网剧烈晃动！'],
  ['All waypoints deleted. Have a nice day!', '所有航点已删除。祝你愉快！'],
  ['Heavy smoke blows from the lock!', '浓烟从锁孔里喷了出来！'],
  ["In a burst of heat and light, you rocket briefly upward... but you can't rise from here.", '热浪和强光骤然迸发，你猛地向上冲了一小段……但这里无法上升。'],
  ['Mutagenic energy floods into you!', '致变能量涌入了你的身体！'],
  ['Something launches a net on you.', '有什么东西朝你射出了一张网。'],
  ['Thank you for visiting Hell. Please come again soon.', '感谢你光临地狱。欢迎下次再来。'],
  ['The gate opens wide!', '大门敞开了！'],
  ['The grapnel guides your strike.', '抓钩引导了你的攻击。'],
  ['The power of Zot is invoked against you!', '佐特之力被引来对付你！'],
  ['The strain on the space-time continuum destroys the shaft!', '时空的扭曲摧毁了竖井！'],
  ['With a burst of heat and light, you rocket upward!', '热浪和强光骤然迸发，你猛地冲上去了！'],
  ['With a soft hiss the gate opens wide!', '随着轻轻的嘶嘶声，大门敞开了！'],
  ['You announce your regal presence to all who would look upon you.', '你向所有能看到你的人宣告王者驾临。'],
  ['You are blinded by the light!', '强光刺得你暂时失明！'],
  ['You avoid being caught in a net.', '你躲开了网。'],
  ['You enter the Zot trap.', '你踏入了佐特陷阱。'],
  ['You feel stable on this floor.', '你感到这一层很稳定。'],
  ['You have escaped!', '你逃出去了！'],
  ['You have passed through the Ziggurat. Zot will hunt you nevermore.', '你闯过了通天塔。佐特再也不会追猎你了。'],
  ['You let out a blood-chilling howl!', '你发出了一声令人毛骨悚然的嚎叫！'],
  ['You raise your head to howl, but no sound comes out.', '你仰头想要嚎叫，却发不出声音。'],
  ['You trail magic in your wake.', '你在身后留下了一道魔力轨迹。'],
  ['Your body decomposes!', '你的身体开始腐烂！'],
  ['Your cacophony subsides as you depart the area.', '你离开这一带时，身边的嘈杂声逐渐平息。'],
  ['Zot already knows this place too well. Descend or flee this branch!', '佐特已经太熟悉这里了。赶快下楼，或者逃离这个分支！'],
  ["Zot's attention fixes on you again. Descend or flee this branch!", '佐特再次盯上了你。赶快下楼，或者逃离这个分支！'],
  ['Your hands begin to glow red.', '你的双手开始泛起红光。'],
  ['You hear a horrible gurgling sound!', '你听见一阵可怕的咕噜声！'],
  ['You hear an angry squeal.', '你听见一声愤怒的尖叫。'],
  ['You hear a faint skittering sound.', '你听见一阵微弱的窸窣声。'],
  ['You hear a chilling moan.', '你听见一声令人胆寒的呻吟。'],
  ['You hear a hideous shriek!', '你听见一声可怕的尖啸！'],
  ['You hear a deafening roar!', '你听见一声震耳欲聋的咆哮！'],
  ['You hear a trumpeting!', '你听见一声嘹亮的长鸣！'],
  ['You hear some strange, mumbled words.', '你听见几句奇怪而含糊的话。'],
  ['You hear the flapping of tiny wings.', '你听见细小翅膀拍打的声音。'],
  ['You feel disoriented.', '你感到晕头转向。'],
  ['You feel very sick.', '你感到很不舒服。'],
  ['You are engulfed in whirling frost.', '你被翻腾的冰霜吞没了。'],
  ['You are engulfed in poison gas.', '你被毒气吞没了。'],
  ['You are engulfed in flames.', '你被火焰吞没了。'],
  ['You are on fire!', '你身上着火了！'],
  ['You are covered in liquid fire! Move or burn!', '你浑身沾满了液态火焰！快移动，不然会继续被灼烧！'],
  ['You are knocked back by the blast.', '你被冲击波击退了。'],
  ['You are knocked back.', '你被击退了。'],
  ['You are yanked forward by the harpoon shot.', '你被射来的鱼叉猛地向前拽去。'],
  ['You conjure some foxfire!', '你召唤出几簇狐火！'],
  ['You fall into the shallow water.', '你跌入了浅水。'],
  ['You fly downwards.', '你向下飞去。'],
  ['Your life force feels restored.', '你感到生命力恢复了。'],
  ['The ice statue glitters chillingly in the dim dungeon light.', '冰雕像在地牢幽暗的光线下闪着刺骨的寒光。'],
  ['A torrent of water rises up through the elemental wellspring!', '一股激流从元素泉眼中涌出！'],
  ['You reach down and open the door.', '你俯身打开了门。'],
  ['You ignite the poison in your surroundings!', '你点燃了周围的毒素！'],
  ['You start waiting.', '你开始等待。'],
  ['You shout for attention!', '你大喊一声，引起注意！'],
  ['Your pack is full.', '你的背包已满。'],
  ['Something unseen opens the door.', '某个看不见的东西打开了门。'],
  ['Deactivating autopickup; reactivate with Ctrl-A.', '已关闭自动拾取；按 Ctrl-A 重新启用。'],
  ['You furiously retaliate!', '你愤怒地反击！'],
  ['You float gracefully downwards.', '你轻盈地飘落下来。'],
  ['You need to wait for the winds to calm down.', '你得等风势平息。'],
  ['Your extra speed is starting to run out.', '你的加速效果即将结束。'],
  ['With a horrendous wail, an alarm goes off!', '一阵刺耳的尖啸响起，警报触发了！'],
  ['You feel like you\'ve forgotten something very important...', '你仿佛忘记了一件十分重要的事……'],
  ['A great freezing vortex appears and lifts you up.', '一道巨大的冰霜漩涡出现，把你托了起来。'],
  ['You feel as though you will be weak longer.', '你感觉虚弱还会持续更久。'],
  ['You cannot issue another dragon\'s call so soon.', '你暂时不能再召唤龙群。'],
  ['A cloud of volatile blastmotes flares up around you! Run!', '一团不稳定的爆裂微粒在你周围亮起！快跑！'],
  ['(Press . to intensify the flame waves.)', '（按 . 增强火焰波。）'],
  ['(press Y on the ability menu to convert to Beogh)', '（在能力菜单按 Y 改信贝奥格。）'],
  ['The burning spray hits you.', '燃烧的液滴击中了你。'],
  ['The liquid fire burns you.', '液态火焰灼烧着你。'],
  ['A cannonade of hail descends around you!', '冰雹如炮弹般砸向你周围！'],
  ['The Council accepts your kill.', '议会认可了你的击杀。'],
  ['You have turned to stone.', '你变成了石头。'],
  ['You resist with some effort.', '你费了些力气抵抗住了。'],
  ['You turn to flesh and can act again.', '你恢复了血肉之躯，可以再次行动。'],
  ['You take on a slight green cast.', '你的身体微微泛绿。'],
  ['You feel a sudden, passing aversion to salt.', '你突然对盐产生了一阵短暂的厌恶。'],
  ['This branch contains the silver rune of Zot.', '佐特的银色符文就在这个分支。'],
  ['t - Shout!  Anything else - Cancel.', 't - 大喊！  其他键 - 取消。'],
  ['You create some ball lightning!', '你制造了几个球状闪电！'],
  ['You fly up into the air.', '你飞到了空中。'],
  ['You are in a cloud of freezing vapour!', '你身处一团冰冷的雾气中！'],
  ['You hold your ground!', '你站稳了脚跟！'],
  ['You slide downwards. The hatch slams shut behind you.', '你滑了下去。舱口在你身后砰然关闭。'],
  ['You slide downwards.', '你滑了下去。'],
  ['The hatch slams shut behind you.', '舱口在你身后砰然关闭。'],
  ['Xom makes a sudden noise!', '佐姆突然弄出一声响动！'],
  ['You hear a splashing noise.', '你听见一阵水花声。'],
  ['"We have you now!"', '“这下抓住你了！”'],
  ['Murray rattles his jaw.', '默里把下颌摇得咔咔响。'],
  ['Gastronok waves his eye-stalks in wide circles.', '加斯特罗诺克挥动眼柄，画出大圈。'],
  ['Gastronok wobbles crazily.', '加斯特罗诺克疯狂地摇晃。'],
  ['Gastronok chants a spell, wobbling all the while.', '加斯特罗诺克一边摇晃，一边吟唱法术。'],
  ['Ashenzari invites you to partake of a vision and a curse of elements and companions.', '艾申札利邀你见证异象，并承受元素与同伴之诅咒。'],
  ['You block the .', '你挡住了攻击。'],
  ['A magical hammer augments the phalanx beetle in a flurry of sparks and slag.', '一柄魔法锤在飞溅的火花与炉渣中强化了方阵甲虫。'],
  ['The forest starts to sway and rumble!', '森林开始摇晃，发出隆隆声！'],
  ['The air gets thick with the scent of sulphur.', '空气中弥漫着浓重的硫磺味。'],
  ['The volcano roars to life, belching forth lava!', '火山轰鸣着苏醒，喷涌出熔岩！'],
  ['In the distance, the volcano erupts with a roar.', '远处的火山轰鸣着喷发了。'],
  ['Something unseen opens the large door.', '某个看不见的东西打开了大门。'],
  ['You pick your way through the web.', '你小心地穿过蛛网。'],
  ['The world spins around you as you enter the gateway.', '踏入传送门时，你感觉天旋地转。'],
  ['As you open the huge gate, it creaks loudly!', '你推开巨门，门发出响亮的嘎吱声！'],
  ['(Press . to continue winding your bee.)', '（按 . 继续给发条蜂上弦。）'],
  ['You sculpt a pair of cannons out of ice!', '你用冰塑出了两门大炮！'],
  ['You bind the heart of a blast furnace in slag iron.', '你把高炉的炉心封进了渣铁。'],
  ['You hear a skittering sound.', '你听见一阵窸窣声。'],
  ['Deactivating autopickup; reactivate with Ctrl-A.', '已关闭自动拾取。按 Ctrl-A 重新开启。'],
  ['There is an entrance to a bailey on this level. Hurry and find it before the portal closes forever!', '这一层有一处城堡外廓入口。趁传送门彻底关闭前赶紧找到它！'],
  ['You can now summon a storm of heavenly clouds to empower your attacks.', '你现在可以召来天界云雾形成风暴，强化你的攻击。'],
  ['You are engulfed in freezing vapours.', '你被冰雾吞没了。'],
  ['Lightning arcs from your hands!', '弧形闪电从你的双手迸发！'],
  ['Robin laughs in a distinctly smug fashion.', '罗宾得意地笑了起来。'],
  ['Robin roars a battlecry!', '罗宾吼出一声战斗号令！'],
  ['Geryon winds a great silver horn.', '革律翁吹响了一支巨大的银号角。'],
  ['The frost grips you!!', '严寒攫住了你！！'],
  ['Sparks of electricity dance around you!', '电火花在你周围跳跃！'],
  ['You throw a poisoned dart.', '你投出一枚淬毒飞镖。'],
  ['Your fire vortex dissipates.', '你的火焰漩涡消散了。'],
])

const combatEvents = new Map([
  ['gestures.', '做了个手势。'], ['gestures at you.', '朝你做了个手势。'], ['casts a spell at you.', '对你施放了法术。'],
  ['is severely damaged.', '严重受损。'], ['is chilled terribly!', '受到了猛烈的冰寒冲击！'],
  ['is engulfed in a cloud of scalding steam.', '被一团滚烫的蒸汽吞没了。'], ['seems to speed up.', '似乎加快了速度。'],
  ['laughs darkly.', '阴沉地笑了。'], ['looks at you with fury.', '怒视着你。'],
  ['attempts to avoid another deathblow, but is too exhausted to transform.', '试图再次躲过致命一击，却因精疲力竭而无法变身。'],
  ['attempts to avoid the deathblow, but fails!', '试图躲过致命一击，却失败了！'],
  ['avoids the killing blow by scattering into a rainbow of bats!', '化作一群虹彩蝙蝠四散飞去，躲过了致命一击！'],
  ['grins serenely.', '平静地咧嘴一笑。'],
  ['flickers, as though insubstantial.', '闪烁了一下，仿佛没有实体。'],
  ['breathes a few words.', '低声念了几句。'], ['gestures wildly.', '疯狂地打着手势。'],
  ['grins evilly.', '邪恶地咧嘴一笑。'], ['mumbles something strange.', '低声嘟囔着古怪的话。'],
  ['is no longer paralysed.', '不再麻痹了。'], ['is no longer petrified.', '解除了石化。'],
  ['is no longer weakened.', '不再虚弱了。'], ['is no longer dazed.', '不再恍惚了。'],
  ['roars deafeningly!', '发出震耳欲聋的咆哮！'], ['roars!', '咆哮起来！'], ['barks!', '吠叫起来！'], ['convulses!', '抽搐起来！'],
  ['draws vitality from your injuries!', '从你的伤口汲取生命力！'],
  ['bursts into living lightning!', '化作一道活体闪电！'],
  ['blinks!', '瞬移了！'],
  ['flickers and vanishes for a moment.', '身影一闪，暂时消失了。'],
  ['gestures wildly while chanting.', '一边吟唱，一边猛烈地挥动双手。'],
  ['gurgles horribly!', '发出可怕的咕噜声！'],
  ['falls from the air.', '从空中坠落了。'],
  ['is moderately damaged.', '受到了中等程度的损伤。'],
  ['is heavily damaged.', '受损严重。'],
  ['is smitten.', '遭到神力打击。'],
  ['is burned terribly!', '被严重灼伤了！'],
  ['is shoved backwards!', '被推得向后退去！'],
  ['is poisoned.', '中毒了。'], ['appears confused.', '看起来陷入了混乱。'],
  ['disappears in a puff of smoke!', '在一团烟雾中消失了！'],
  ['stops to sniff the ground.', '停下来嗅了嗅地面。'],
  ['resists with almost no effort.', '几乎不费力就抵抗住了。'],
  ['is engulfed in poison gas.', '被毒气吞没了。'],
  ['goes berserk!', '陷入了狂暴！'], ['bellows!', '发出一声吼叫！'], ['growls angrily.', '愤怒地低吼。'],
  ['is caught in a web!', '被蛛网缠住了！'], ['is staggered.', '被打得踉跄。'],
  ['struggles to escape constriction.', '挣扎着想要摆脱缠绕。'], ['escapes!', '挣脱了！'],
  ['pauses to sniff the ground.', '停下来嗅了嗅地面。'],
  ['disappears in a burst of colours!', '在一阵彩光中消失了！'],
  ['overflows with resentment.', '怨气冲天。'], ['is enfeebled!', '变得衰弱了！'],
  ['waves its antennae.', '挥动着触角。'], ['falls apart.', '散架了。'],
  ['is knocked back by the sudden gust.', '被突如其来的狂风击退了。'],
  ['is electrocuted!', '遭到了电击！'], ['fades away.', '逐渐消失了。'], ['quivers.', '颤动起来。'], ['leaps!', '跳了起来！'],
  ['is engulfed in freezing vapours.', '淹没在冰雾中。'], ['is engulfed in noxious fumes.', '被有毒烟雾吞没了。'],
  ['is hit by a branch!', '被树枝打中了！'], ['is struck by an arc of lightning.', '被弧形闪电击中了。'],
  ['gives a hideous shriek!', '发出一声骇人的尖啸！'], ['gives a chilling moan.', '发出一声令人胆寒的呻吟。'],
  ['shimmers and vanishes!', '身影闪烁了一下，随即消失了！'], ['dissolves into shadows!', '消融在阴影里！'],
  ['sputters.', '发出噼啪声。'], ['puffs mist at you.', '朝你喷出一团雾气。'],
  ['becomes paralysed!', '陷入了麻痹！'], ['suddenly looks paralysed!', '突然看起来动弹不得！'],
  ['is no longer paralysed.', '摆脱了麻痹。'], ['is no longer moving slowly.', '行动不再迟缓。'],
  ['seems to grow stronger.', '似乎变得更强了。'], ['flies into a frenzy!', '陷入了狂乱！'],
  ['is lightly damaged.', '轻度受损。'], ['is severely damaged.', '严重受损。'], ['is almost destroyed.', '几近损毁。'],
  ['struggles to breathe.', '艰难地喘息着。'], ['gasps for air!', '急促地喘气！'],
  ['is struck by an electric surge.', '遭到电流冲击。'], ['is struck by an electric surge!', '遭到电流冲击！'],
  ['chants while flapping its wings at you.', '一边朝你扇动翅膀，一边吟唱。'],
  ['picks up a beetle and eats it.', '捡起一只甲虫吃掉了。'],
  ['draws from the surrounding life force!', '汲取了周围的生命力！'],
  ['binds the souls of nearby monsters.', '束缚了附近怪物的灵魂。'],
  ['fires a shard of itself at you.', '朝你射出一块从身上剥落的碎片。'],
  ['sprays incendiary fluid at you.', '朝你喷出可燃液体。'],
  ['calls freezing cold from the walls.', '从墙壁中引出刺骨的寒气。'],
  ['weaves intricate patterns with the tip of its tongue.', '用舌尖编织出繁复的图案。'],
  ['gestures with its tail at you.', '朝你摆动尾巴。'],
  ['launches a sporangium.', '发射了一个孢子囊。'],
  ['pulsates with a strange energy.', '有一股奇异的能量在它身上脉动。'],
  ['spins a strand of pure energy.', '纺出一缕纯粹的能量。'],
  ['weaves a glowing orb of energy.', '织出一颗发光的能量球。'],
  ['calls out to the forest.', '向森林发出呼唤。'],
  ['is yanked forward by the harpoon shot.', '被射来的鱼叉猛地拽了过去。'],
  ['hurls a spray of splinters at you.', '朝你掷出一阵碎片。'],
  ['howls a warning cry!', '嚎叫着发出警告！'],
  ['spits lava at you.', '朝你吐出熔岩。'],
  ['fires a salvo of icy shards.', '齐射出一连串冰片。'],
  ['fires a burst of electricity at you.', '朝你射出一股电流。'],
  ['gives a loud, deep croak!', '发出一声又响又低沉的蛙鸣！'],
  ['turns neutral.', '转为中立。'],
  ['screeches an impossible riddle in a mystic tongue.', '用神秘的语言尖声念出一个无解的谜语。'],
  ['winds down and falls to the ground.', '发条松尽，掉到了地上。'],
  ['falls apart, revealing its core!', '散架了，露出了核心！'],
  ['falls apart and the last of its fire goes out.', '散架了，最后一点火光也熄灭了。'],
  ['coils itself and waves its upper body at you.', '盘起身子，朝你摆动上半身。'],
  ['finishes expelling the water from its lungs.', '终于把肺里的水全排了出来。'],
  ['forges a skittering defender to stand by its side.', '锻造出一只疾行的守卫，让它护在自己身边。'],
  ['prays to its god.', '向自己信奉的神祈祷。'],
])

const attackEffects = new Map([
  ['The great blast of fire engulfs', '猛烈的焰爆吞没了'], ['The fireball engulfs', '火球吞没了'],
  ['The fiery plasma hits', '炽热的等离子体击中了'], ['The living lightning misses', '活体闪电没能击中'],
  ['The spray of metal splinters misses', '飞溅的金属碎片没能击中'],
  ['The spray of metal splinters hits', '飞溅的金属碎片击中了'],
  ['The fiery plasma misses', '炽热的等离子体没能击中'],
  ['The concussive blast engulfs', '震荡冲击吞没了'],
  ['The hail pelts', '冰雹猛烈砸向'], ['The hail misses', '冰雹没能击中'],
  ['The zombie hands constrict', '僵尸之手紧紧缠住了'],
  ['You pounce on', '你猛扑向'], ['You lunge at', '你突进并扑向'],
  ['You swap places with', '你与以下目标交换了位置：'],
  ['The burst of rock shards engulfs', '迸射的岩石碎片吞没了'], ['The blast of rock fragments hits', '炸开的碎石击中了'],
  ['The flurry of pyrophoric scales misses', '纷飞的燃火鳞片没能击中'], ['The spray of wooden splinters hits', '飞溅的木屑击中了'],
  ['A tree reaches out and hits', '一棵树伸出枝条击中了'], ['You blow up', '你炸飞了'], ['The sign of ruin forms upon', '毁灭印记出现在：'],
  ['The air twists around and strikes', '空气扭成涡流，击中了'],
  ['The confined air twists around weakly and strikes', '受限的气流微弱地旋动，击中了'],
  ['The open air twists around violently and strikes', '开阔处的气流猛烈地旋动，击中了'],
  ['The wavering orb of destruction weakly hits', '摇曳的毁灭法球轻轻击中了'],
  ['The poisoned dart hits', '淬毒飞镖击中了'],
  ['You destroy', '你摧毁了'],
  ['Your grab misses', '你没能抓住'],
])

const projectileNames = new Map([['bolt', '弩矢'], ['arrow', '箭矢'], ['sling bullet', '投石弹'], ['slug', '弹丸']])
const projectileActions = new Map([
  ['hits', '击中了'], ['misses', '没有击中'], ['barely misses', '险些击中'], ['closely misses', '险些击中'],
  ['completely misses', '完全没能击中'], ['burns', '灼伤了'], ['freezes', '冻伤了'], ['pierces through', '贯穿了'],
])

// Only fixed engine dialogue belongs here. Never translate arbitrary text in
// quotes: it can be a player-supplied name or a user-authored message.
const monsterDialogue = new Map([
  ["What's happening?!", '怎么回事？！'],
  ['Escape, thou infectious beef-witted pissant!', '逃命吧，你这会传染的蠢货！'],
  ['Scamper away, thou erky common-kissing mammet!', '快滚吧，你这讨人嫌的下贱木偶！'],
  ['Scamper home, thou warped beetle-headed hugger-mugger!', '滚回老家吧，你这脑袋像甲虫一样歪的鬼祟家伙！'],
  ['I shall feast on thy head!', '我要拿你的脑袋饱餐一顿！'],
  ['Get thee gone, thou froward hedge-born mule!', '滚开，你这不听话的野骡子！'],
  ['Flounder, thou tasty mouthful!', '挣扎吧，你这可口的小点心！'],
  ['If I had legs, you would be dead twenty times over!', '要是我还有腿，你早就死过二十回了！'],
  ['Turn tail whilst thy luck holds!', '趁你还有点运气，夹着尾巴逃吧！'],
  ['I shall devour thy gizzard!', '我要吞掉你的内脏！'],
  ['I shall feast on thy gizzard!', '我要拿你的内脏饱餐一顿！'],
  ['Remove thy stench whilst thou can!', '趁还能走，快带着你那身臭气滚开！'],
  ['Crawl home, thou grime-gilt weather-bitten lout!', '爬回家去吧，你这满身脏污的粗汉！'],
  ["Surrender to Beogh and we'll let you live!", '向贝奥格投降，我们就饶你一命！'],
  ['Beogh offers mercy even to people such as you. Join us and be reborn!', '连你这样的人，贝奥格也愿意宽恕。加入我们，获得新生！'],
  ['O dreadful one, destroy my foe!', '可怖的主啊，消灭我的敌人！'],
  ["It's true, you are what you eat.", '果然，吃什么就会变成什么。'],
  ['Take thy face hence whilst thou art whole!', '趁你还完好无损，快从我眼前消失！'],
  ['Go! Away!', '走！开！'],
  ['Thy gizzard shall be my breakfast!', '我要拿你的内脏当早餐！'],
  ['Your kind have come here before. I understand now why. You desire death...', '你这种人以前也来过这里。我现在明白了：你一心求死……'],
  ["Now you see me, now you don't...", '现在你看得见我，下一刻就看不见了……'],
  ["Don't worry, I'll kill you fast.", '别担心，我会让你死得很快。'],
  ['You will soon forget everything.', '你很快就会忘记一切。'],
  ['Look into my eyes.', '看着我的眼睛。'],
  ["I'm your fate.", '我就是你的命运。'],
  ['Die, monster!', '死吧，怪物！'],
  ["Don't try to resist!", '别想反抗！'],
  ['Time to reap what you sow.', '该自食其果了。'],
  ['Do you like me?', '你喜欢我吗？'],
  ['You will never... NEVER!!!', '你永远不会……永远不会！！！'],
  ['I am the angel of ZOT!!!', '我是佐特的天使！！！'],
  ['Only death can liberate you!', '唯有死亡才能让你解脱！'],
  ["You'll know eternity soon.", '你很快就会知道什么是永恒。'],
  ["You're disturbing me! I'll have to kill you!", '你打扰到我了！看来我得杀了你！'],
  ['Why did you come here?', '你为什么要来这里？'],
  ["I'm really upset.", '我真的很生气。'],
  ['I hate your company.', '我讨厌你待在这儿。'],
  ["I don't like beings like you!", '我不喜欢你这种家伙！'],
  ["Stop bothering me, or I'll kill you!", '别再烦我，否则我就杀了你！'],
  ['You are a ghastly nuisance!', '你真是烦死人了！'],
  ['I believe in me!', '我相信我自己！'],
  ['You need a new perspective.', '你该换个角度看世界。'],
  ['Let me show you how many colours things can be!', '让我告诉你，万物能有多少种颜色！'],
  ['Beogh has given me so many different colours to drink.', '贝奥格赐给我好多种颜色，让我喝个够。'],
  ["I was weak before I became an orc, but now I'm strong. And I'll get stronger.", '变成兽人之前我很弱，现在我很强，而且还会更强。'],
  ["Everything's been so different since that missionary gave me these suspenders.", '自从那个传教士送了我这副吊带，一切都不一样了。'],
  ['Such pretty colours everywhere...', '到处都是好漂亮的颜色……'],
  ["What are you like inside? I'll break you open and find out!", '你里面是什么样的？把你掰开就知道了！'],
  ["It's all true! You just have to believe!", '全都是真的！你只要相信就行！'],
  ['Look beyond the surface! Nothing is what it seems!', '别只看表面！没有一样东西像看起来那么简单！'],
  ["I'll make you see things how they really are!", '我要让你看清万物的真面目！'],
  ["There's so much colour in the world. Let me show it to you.", '这世界有那么多颜色，让我指给你看。'],
  ['The problem is, you see everything in terms of black and white.', '问题就在于，你看什么都只有黑和白。'],
  ['Things are no longer grey! Not since my great insight!', '一切都不再是灰色的了！自从我顿悟之后就不是了！'],
])
const dialogueVerbs = new Map([
  ['says', '说道'], ['very coldly says', '冷冷地说'], ['shouts', '大喊'], ['yells', '大叫'],
  ['roars', '咆哮'], ['screams', '尖叫'], ['snarls', '低吼'], ['gurgles', '咕噜着说'],
  ['trumpets', '高声喊道'], ['sneers', '冷笑着说'], ['asks', '问道'], ['whispers', '低语'], ['giggles', '咯咯笑着说'],
  ['mutters', '嘟囔道'],
])
const monsterSpeech = new RegExp(`^(.+?) (${[...dialogueVerbs.keys()].join('|')})(?: (?:at |to )?(you))?[,.] "([^"]+)"$`)

function effectTarget(raw: string): string {
  const clause = /^(.*?)(?:\s+(but does no damage|terribly))?$/.exec(raw)!
  const target = translateCapture(clause[1])
  return target + (clause[2] === 'but does no damage' ? '，但没有造成伤害' : clause[2] === 'terribly' ? '，使其严重受创' : '')
}

function encounterName(raw: string): string {
  const count = /^(\d+) ([a-z][a-z -]+)$/.exec(raw)
  if (!count) return translateCapture(raw)
  const plural = count[2]
  const candidates = [plural, plural.replace(/ies$/, 'y'), plural.replace(/ves$/, 'f'), plural.replace(/es$/, ''), plural.replace(/s$/, '')]
  for (const candidate of new Set(candidates)) {
    const name = translateCapture(candidate)
    if (name !== candidate) return `${count[1]} 个${name}`
  }
  return raw
}

const floorNumbers = new Map([
  ['one', '1'], ['two', '2'], ['three', '3'], ['four', '4'], ['five', '5'],
  ['six', '6'], ['seven', '7'], ['eight', '8'], ['nine', '9'], ['ten', '10'],
])

export function floorObject(raw: string): string {
  if (!matcher) return raw
  const bare = raw.replace(/^(?:an?|the)\s+/, '')
  // These phrases expose only an appearance or a generated label, not an ID.
  const label = /^scroll labelled (.+)$/.exec(bare)
  if (label) return `标签为「${label[1]}」的卷轴`
  const parchment = /^parchment of (.+)$/.exec(bare)
  if (parchment) return `「${translateCapture(parchment[1])}」羊皮纸`
  const parts = /^(\d+|one|two|three|four|five|six|seven|eight|nine|ten) (items?|gold pieces?|(?:stone )?(?:stairs|staircases?)(?: leading (?:up|down))?)$/.exec(bare)
  if (parts) {
    const n = floorNumbers.get(parts[1]) ?? parts[1]
    if (parts[2].startsWith('item')) return `${n} 件物品`
    if (parts[2].startsWith('gold')) return `${n} 枚金币`
    const direction = parts[2].endsWith(' down') ? '向下的' : parts[2].endsWith(' up') ? '向上的' : ''
    return `${n} 段${direction}${parts[2].startsWith('stone ') ? '石' : ''}楼梯`
  }
  const body = /^(.+) (corpse|skeleton)$/.exec(bare)
  if (body) return `${translateCapture(body[1])}的${body[2] === 'corpse' ? '尸体' : '骸骨'}`
  const item = translateItem(matcher, raw)
  if (item && item !== raw) return item
  return translateCapture(raw)
}

const combatVerbs = Object.keys(VERB_ZH).sort((a, b) => b.length - a.length).join('|')
// Consume the article first so "The zap hits …" uses "zap" as the subject.
const combatLine = new RegExp(
  `^((?:(?:[Tt]he|[Aa]n?)\\s+)?\\S.*?)\\s+(?:(barely|closely|completely)\\s+)?(${combatVerbs})\\s+(.+?)(,?\\s+but (?:does|do) no damage)?([.!]+)$`,
)

export function translateCombatActor(raw: string): string | null {
  if (/^(?:the )?zombie hands$/i.test(raw)) return '僵尸之手'
  if (/^your grab$/i.test(raw)) return '你的擒抱'
  const translated = translateCapture(raw)
  return /\p{Script=Han}/u.test(translated) && (
    /^.+['’]s ghost$/.test(raw) || !/[A-Za-z]/.test(translated.replace(/「[^」]*」/g, ''))
  ) ? translated : null
}

/** Match only when both actors and any named weapon can be resolved. */
function translateCombat(plain: string): string | null {
  if (splitSentences(plain).length > 1) return null
  const match = combatLine.exec(plain.replace(/\n[ \t]*/g, ' '))
  if (!match) return null
  const [, subject, adverb, verb, targetClause, noDamage, punctuation] = match
  const actor = translateCombatActor(subject)
  const resolved = (name: string): boolean =>
    /[\u3400-\u9fff]/.test(name) && !/[A-Za-z]/.test(name.replace(/「[^」]*」/g, ''))
  // An engine-generated ally name can be opaque. Allow a single proper name
  // for an unarmed hit/miss when the other actor is recognized.
  const armed = /^(.+?) with (?:(?:its|their|his|her|your) )?(.+)$/.exec(targetClause)
  const namedActor = !armed && /^(?:hits|misses)$/.test(verb) && /^[A-Z][a-z]+$/.test(subject) ? subject : null
  const attacker = actor ?? namedActor
  const defender = translateCombatActor(armed?.[1] ?? targetClause)
  if (!attacker || !defender) return null
  if (!armed) return combatBody(attacker, defender, verb, adverb, !!noDamage, punctuation)
  if (!matcher) return null
  const weapon = translateItem(matcher, armed[2])
  if (!weapon || !resolved(weapon)) return null
  return combatBody(`${attacker}用${weapon}`, defender, verb, adverb, !!noDamage, punctuation)
}

function combatBody(actor: string, target: string, verb: string, adverb: string | undefined,
  noDamage: boolean, punct: string): string {
  let body: string
  if (verb.startsWith('miss')) {
    body = adverb === 'barely' ? `${actor}险些击中${target}`
      : adverb === 'closely' ? `${actor}差一点就击中${target}`
        : adverb === 'completely' ? `${actor}完全没有击中${target}`
          : `${actor}没有击中${target}`
  } else {
    const manner = adverb === 'barely' ? '勉强' : adverb === 'completely' ? '完全' : ''
    body = `${actor}${manner}${VERB_ZH[verb] ?? verb}${target}`
  }
  if (noDamage) body += '，但没有造成伤害'
  return body + punct.replace(/!/g, '！').replace(/\./g, '。')
}

/** "Aim: a goblin, wielding a +0 dagger (moderately wounded, 100% to hit)". */
export function translateAimLine(plain: string): string | null {
  const m = /^(Aim|Confirm quaff):\s*(.+)$/.exec(plain)
  if (!m) return null
  let core = m[2].trim()
  let status: string[] = []
  const paren = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(core)
  if (paren) {
    core = paren[1]
    status = paren[2].split(',').map((s) => s.trim()).filter(Boolean)
  }
  const parts = core.split(/,\s*/)
  const head = translateCapture(parts[0])
  const extras = parts.slice(1).map((p) => translateCapture(p))
  let out = `${m[1] === 'Aim' ? '瞄准' : '确认饮用'}：${head}${extras.length ? '，' + extras.join('，') : ''}`
  const st = status.map(translateStatusWord)
  if (st.length) out += `（${st.join('，')}）`
  return out
}

/** "Dungeon:1" → "地牢:1"; numbers and already-Chinese values pass through. */
export function translatePlaceValue(tail: string): string {
  if (!matcher) return tail
  const m = /^([A-Za-z][A-Za-z' -]*?)((?::\d+)+)?$/.exec(tail.trim())
  if (!m) return tail
  const name = m[1].trim()
  const depth = m[2] ?? ''
  const hit = matcher.exact.get(name) ?? matcher.exact.get(name.replace(/^(?:the|a|an) /i, ''))
  return hit ? hit + depth : tail
}

/** Long English prose that maps 1:1 to a database entry (species blurbs). */
let proseLookup: ((text: string) => string | null) | null = null

export function setProseLookup(fn: (text: string) => string | null): void {
  proseLookup = fn
}

function splitSentences(text: string): string[] {
  // Hard-wrapped log lines arrive with embedded newlines; treat them as spaces
  // so a sentence split across two lines is still translated as one unit.
  const flat = text.replace(/\n/g, ' ')
  const out: string[] = []
  const re = /[.!?]\s+(?=[<A-Z0-9"“'])|\sx\d+;\s+(?=[A-Z])/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(flat))) {
    // Keep the whitespace that follows the punctuation so joining untouched
    // English sentences cannot glue them together ("A.B").
    const end = m.index + m[0].length
    out.push(m[0].startsWith(' x') ? flat.slice(last, flat.indexOf(';', m.index)) : flat.slice(last, end))
    last = end
  }
  out.push(flat.slice(last))
  return out.filter((p) => p.length > 0)
}

/** One attempt, no cache: used for a whole line and for each of its sentences. */
function translateOne(text: string): string | null {
  const line = text.trim()
  if (/^The air around you briefly surges with heat, but it (?:quickly )?dissipates\.$/.test(line)) {
    return `你周围的空气骤然一热，但热浪${line.includes('quickly') ? '很快' : ''}消散了。`
  }
  const dismount = /^You dismount your ([^.!?]+)\.([!?]?)$/i.exec(line)
  if (dismount) return `你从${translateCapture(`your ${dismount[1]}`)}身上下来。`.replace(/。。$/, '。').replace(/。([!?])$/, '！')
  const petCombat = /^(Your [^.!?]+?)\s+(?:(barely|closely|completely)\s+)?(bites|hits|misses|claws|pecks|stings|poisons|burns|freezes)\s+((?:the|an?|your)\s+[^.!?]+?)(,?\s+but (?:does|do) no damage)?([.!]+)$/i.exec(line)
  if (petCombat) {
    const actor = translateCombatActor(petCombat[1])
    const target = translateCombatActor(petCombat[4])
    if (actor && target) {
      return combatBody(actor, target, petCombat[3].toLowerCase(), petCombat[2]?.toLowerCase(), !!petCombat[5], petCombat[6])
    }
  }
  const waterSplash = /^([^.!?]+) splashes around in the water([.!]+)$/i.exec(line)
  if (waterSplash) return `${translateCapture(waterSplash[1])}在水中扑腾。`.replace(/。+$/, waterSplash[2].includes('!') ? '！' : '。')
  const partlyExplored = /^Partly explored, (.+)\.$/.exec(line)
  if (partlyExplored) {
    const reasons: Record<string, string> = {
      "can't reach some places": '有些地方无法到达',
      'cannot reach some places': '有些地方无法到达',
      'unopened door': '有未打开的门',
      'unopened doors': '有未打开的门',
      items: '有物品未拾取', monsters: '还有怪物',
    }
    const clauses = partlyExplored[1].split(/,\s*/)
    if (clauses.every(clause => reasons[clause])) return `探索未完成：${clauses.map(clause => reasons[clause]).join('，')}。`
  }
  const seed = /^Game seed: (\d+)(?: \((custom seed|classic levelgen)\))?$/.exec(line)
  if (seed) {
    const mode = seed[2] === 'custom seed' ? '（自定义种子）' : seed[2] === 'classic levelgen' ? '（经典地图生成）' : ''
    return `游戏种子：${seed[1]}${mode}`
  }
  const exact = explorationCopy.get(line)
  if (exact) return exact
  const sewerPortal = /^There is an entrance to a sewer on this level\. Hurry and find it before the portal rusts away!$/.exec(line)
  if (sewerPortal) return '本层有一处下水道入口。趁传送门消失前赶快找到它！'
  const stairs = /^You (fly|slide|climb) (up|down)wards\.$/.exec(line)
  if (stairs) return `你向${stairs[2] === 'up' ? '上' : '下'}${stairs[1] === 'fly' ? '飞去' : stairs[1] === 'slide' ? '滑去' : '攀爬'}。`
  const gate = /^You (fly|go) (up|down) through the gate\.$/.exec(line)
  if (gate) return `你向${gate[2] === 'up' ? '上' : '下'}${gate[1] === 'fly' ? '飞越' : '穿过'}大门。`
  const stumble = /^In your confused state, you trip and fall (back )?(down the stairs|through the gate)\.$/.exec(line)
  if (stumble) {
    const destination = stumble[2] === 'down the stairs'
      ? (stumble[1] ? '摔回了楼下' : '摔下了楼梯')
      : (stumble[1] ? '摔回了门的另一边' : '跌过了大门')
    return `你在混乱中绊了一跤，${destination}。`
  }
  const shaft = /^You (fall|are sucked) into a shaft and drop (\d+) floors?!$/.exec(line)
  if (shaft) return `你${shaft[1] === 'fall' ? '掉进' : '被吸进'}竖井，坠落了 ${shaft[2]} 层！`
  const waypoint = /^Waypoint (\d+) (assigned to|re-assigned to|re-assigned from) (.+)\.$/.exec(line)
  if (waypoint) {
    if (waypoint[2] !== 're-assigned from') return `航点 ${waypoint[1]} 已${waypoint[2] === 're-assigned to' ? '重新' : ''}设在${translatePlaceValue(waypoint[3])}。`
    const ends = /^(.*?) to (.+)$/.exec(waypoint[3])
    if (ends) return `航点 ${waypoint[1]} 已从${translatePlaceValue(ends[1])}移至${translatePlaceValue(ends[2])}。`
  }
  if (line === 'Your wave of flame reaches its maximum intensity and dissipates.') return '你的火焰波达到最强后消散了。'
  const funeral = /^You hear the lone wailing of a (very )?distant funeral chant\.$/.exec(line)
  if (funeral) return `你听见${funeral[1] ? '极远处' : '远处'}传来孤零零的丧歌哀声。`
  const branchWelcome = /^Welcome (back )?to (?:the )?([^.!?]+)!$/.exec(line)
  if (branchWelcome) {
    const place = translatePlaceValue(branchWelcome[2])
    if (place !== branchWelcome[2] && /\p{Script=Han}/u.test(place)) return `欢迎${branchWelcome[1] ? '回到' : '来到'}${place}！`
  }
  const thrown = /^Throw: (\d+) darts? \((poison|curare|atropa|datura)\)$/.exec(line)
  if (thrown) {
    const coatings: Record<string, string> = { poison: '淬毒', curare: '箭毒', atropa: '颠茄', datura: '曼陀罗' }
    return `投掷：${coatings[thrown[2]]}飞镖 ×${thrown[1]}`
  }
  const batReturn = /^The (bat shimmers|bats swarm back together) and (.+) reappears in a puff of iridescent mist\.$/.exec(line)
  if (batReturn) {
    const subject = translateCapture(batReturn[2])
    if (subject !== batReturn[2]) return `${batReturn[1] === 'bat shimmers' ? '蝙蝠闪烁了一下' : '蝙蝠群重新聚在一起'}，${subject}在一团虹彩雾气中重新出现。`
  }
  const talk = monsterSpeech.exec(line)
  if (talk) {
    const copy = monsterDialogue.get(talk[4])
    if (copy) return `${translateCapture(talk[1])}${talk[3] ? '对你' : ''}${dialogueVerbs.get(talk[2])}：“${copy}”`
  }
  const begins = /^(.+?) begins (.+)\.$/.exec(line)
  if (begins) {
    const actor = translateCapture(begins[1])
    const actions: Record<string, string> = {
      'carving another notch in his scythe': '开始在他的镰刀上再刻一道记号',
      'carving another notch in her scythe': '开始在她的镰刀上再刻一道记号',
    }
    if (actions[begins[2]]) return `${actor}${actions[begins[2]]}。`
  }
  const miscast = /^You miscast ([^.!?]+)\.$/.exec(line)
  if (miscast) return `你施放${translateCapture(miscast[1])}失败了。`
  const sporeRelease = /^([^.!?]+) releases? spores? (?:at|around|near) ([^.!?]+)\.?$/i.exec(line)
  if (sporeRelease) return `${translateCapture(sporeRelease[1])}向${translateCapture(sporeRelease[2])}释放了孢子。`
  const sporeCloud = /^([^.!?]+) is engulfed in a cloud of (?:dizzying|sleep-inducing|soporific) spores?\.?$/i.exec(line)
  if (sporeCloud) return `${translateCapture(sporeCloud[1])}被一团令人眩晕的孢子吞没了。`
  const sleepEffect = /^([^.!?]+) (?:falls|is sent) into a deep sleep\.?$/i.exec(line)
  if (sleepEffect) return `${translateCapture(sleepEffect[1])}陷入了沉睡。`
  const bloodyFeature = /^There is (.+?), spattered with blood here\.$/.exec(line)
  if (bloodyFeature) {
    const feature = featureName(bloodyFeature[1])
    if (feature) return `这里有${feature}，上面溅着血。`
  }
  const robinThrow = /^Robin throws (the (?:hob)?goblin) at you!$/.exec(line)
  if (robinThrow) return `罗宾把${translateCapture(robinThrow[1])}朝你扔了过来！`
  const skitter = /^([^.!?]+)'s many legs skitter( faintly)?\.$/.exec(line)
  if (skitter) return `${translateCapture(skitter[1])}的许多条腿快速移动，发出${skitter[2] ? '轻微的' : ''}窸窣声。`
  const curse = /^([^.!?]+) mutters an ancient curse at ([^.!?]+)\.$/.exec(line)
  if (curse) return `${translateCapture(curse[1])}低声念起古老的咒语，诅咒${translateCapture(curse[2])}。`
  const rangedHit = /^([^.!?]+) hits ([^.!?]+) from afar with (a [+-]\d+ [^.!?]+)\.$/.exec(line)
  if (rangedHit) return `${translateCapture(rangedHit[1])}用${floorObject(rangedHit[3])}从远处击中了${translateCapture(rangedHit[2])}。`
  const armour = /^(The .+?) is intact enough to wear\.$/.exec(line)
  if (armour) return `${floorObject(armour[1])}保存得足够完好，可以穿戴。`
  const magic = /^A flurry of magic pours from ([^.!?]+)'s injured body!$/.exec(line)
  if (magic) return `一股魔力从${translateCapture(magic[1])}受伤的身体里涌出！`
  const wings = /^([^.!?]+)'s wings beat fiercely\.$/.exec(line)
  if (wings) return `${translateCapture(wings[1])}猛烈地扇动翅膀。`
  const soul = /^([^.!?]+)'s soul is no longer bound\.$/.exec(line)
  if (soul) return `${translateCapture(soul[1])}的灵魂不再受束缚。`
  const reflect = /^You block ([^.!?]+) with your ([^.!?]+)\.\.\. and reflect it back!$/.exec(line)
  if (reflect) return `你用${floorObject(reflect[2])}挡住了${floorObject(reflect[1])}……并将其反射回去！`
  const shield = /^Your (\+\d+ [^.!?]+shield[^.!?]*) blocks ([^.!?]+)\.\.\. and reflects it back!$/.exec(line)
  if (shield) {
    const missile = shield[2] === 'the spray of wooden splinters' ? '飞溅的木屑' : floorObject(shield[2])
    return `你的${floorObject(shield[1])}挡住了${missile}……并将其反射回去！`
  }
  const divineAid = /^([^.!?]+) invokes the aid of its god against ([^.!?]+)\.$/.exec(line)
  if (divineAid) return `${translateCapture(divineAid[1])}祈求所信奉的神出手对付${translateCapture(divineAid[2])}。`
  const sensed = /^You sensed (\d+) shops\/portals\.$/.exec(line)
  if (sensed) return `你感知到 ${sensed[1]} 处商店或传送门。`
  const charges = /^([a-zA-Z] - )(an? wand of .+?) \((\d+)\) \(gained (\d+) charges?\)$/.exec(line)
  if (charges) return `${charges[1]}${floorObject(charges[2])}（${charges[3]} 次）（增加 ${charges[4]} 次充能）`
  const reassigned = /^([a-zA-Z] -> [a-zA-Z] - )(.+)$/.exec(line)
  if (reassigned) {
    const item = floorObject(reassigned[2])
    if (item !== reassigned[2]) return reassigned[1] + item
  }
  const namedState = /^([A-Z][a-z]+) (?:is (moderately wounded|heavily wounded|knocked back by the sudden gust)\.|(fires a harpoon shot at you)\.)$/.exec(line)
  if (namedState) {
    const states = new Map([['moderately wounded', '受了中伤。'], ['heavily wounded', '受了重伤。'], ['knocked back by the sudden gust', '被突如其来的狂风击退了。'], ['fires a harpoon shot at you', '朝你射出一支鱼叉。']])
    return translateCapture(namedState[1]) + states.get(namedState[2] ?? namedState[3])
  }
  const rootStrike = /^A root smacks ([^.!?]+) from below!$/.exec(line)
  if (rootStrike) return `一条树根从下方抽中了${translateCapture(rootStrike[1])}！`
  const golemCore = /^Your blazeheart golem's core (grows cold and it stops moving|flares to life once more)\.$/.exec(line)
  if (golemCore) return `${translateCapture('your blazeheart golem')}的核心${golemCore[1].startsWith('grows') ? '冷却了，它停止了动作' : '重新燃烧起来'}。`
  const beeAim = /^Your clockwork bee locks its sights upon ([^.!?]+)\.$/.exec(line)
  if (beeAim) return `${translateCapture('your clockwork bee')}锁定了${translateCapture(beeAim[1])}。`
  const flooded = /^Water floods into ([^.!?]+)'s lungs!$/.exec(line)
  if (flooded) return `水涌入了${translateCapture(flooded[1])}的肺里！`
  const wrath = /^([^.!?]+) calls down the wrath of (Makhleb|Beogh) upon you\.$/.exec(line)
  if (wrath) {
    const god = wrath[2] === 'Makhleb' ? '马克莱布' : '贝奥格'
    return `${translateCapture(wrath[1])}召来${god}的怒火惩罚你。`
  }
  const prayer = /^([^.!?]+) (prays to|utters an invocation to|mumbles some strange prayers to) (Makhleb|Beogh)( against you)?\.$/.exec(line)
  if (prayer) {
    const god = prayer[3] === 'Makhleb' ? '马克莱布' : '贝奥格'
    const subject = translateCapture(prayer[1])
    if (prayer[2] === 'mumbles some strange prayers to') {
      return `${subject}低声向${god}念起古怪的祷词${prayer[4] ? '来对付你' : ''}。`
    }
    return `${subject}向${god}${prayer[2] === 'prays to' ? '祈祷' : '发出祈请'}。`
  }
  const spire = /^Your lightning spire shoots out a bolt of lightning at ([^.!?]+)!$/.exec(line)
  if (spire) return `你的闪电塔朝${translateCapture(spire[1])}射出一道闪电！`
  const convulsions = /^([A-Z][a-z]+) convulses([.!]+)$/.exec(line)
  if (convulsions) return `${translateCapture(convulsions[1])}抽搐起来${convulsions[2].replace(/!/g, '！').replace(/\./g, '。')}`
  const spines = /^([^.!?]+) is struck by ([^.!?]+)'s spines\.$/.exec(line)
  if (spines) return `${translateCapture(spines[1])}被${translateCapture(spines[2])}的尖刺击中了。`
  const vigour = /^([^.!?]+) drains (your(?: [^.!?]+)?)(?:'s)? vigour!$/.exec(line)
  if (vigour) {
    const actor = vigour[1] === 'Something' ? '某个东西' : translateCapture(vigour[1])
    const target = vigour[2] === 'your' ? '你' : translateCapture(vigour[2].replace(/'s$/, ''))
    return `${actor}汲取了${target}的活力！`
  }
  const unravel = /^([^.!?]+)'s magical effects unravel!$/.exec(line)
  if (unravel) return `${translateCapture(unravel[1])}身上的魔法效果消散了！`
  const wearItem = /^You (finish putting on|remove) your ([^.!?]+)\.$/.exec(line)
  if (wearItem) return `你${wearItem[1] === 'remove' ? '脱下了' : '穿戴好了'}${floorObject(wearItem[2])}。`
  const readScroll = /^As you read the (scroll (?:of|labelled) [^.!?]+), it crumbles to dust\.$/.exec(line)
  if (readScroll) return `你读完${floorObject(readScroll[1])}，它随即碎成了粉尘。`
  const smokeCorpse = /^([^.!?]+)'s corpse disappears in a puff of smoke!$/.exec(line)
  if (smokeCorpse) return `${translateCapture(smokeCorpse[1])}的尸体在一团烟雾中消失了！`
  const burned = /^You (burn|melt) ([^.!?]+) terribly([.!]+)$/.exec(line)
  if (burned) return `你${burned[1] === 'burn' ? '严重灼伤了' : '猛烈地熔化了'}${translateCapture(burned[2])}${burned[3].replace(/!/g, '！').replace(/\./g, '。')}`
  const comparison = /^You (?:open|hammer|flatten|pound) ([^.!?]+) like (?:a (pillowcase|gong|pancake)|an (anvil))(!+)$/.exec(line)
  if (comparison) {
    const target = translateCapture(comparison[1])
    const copies: Record<string, string> = { pillowcase: `你像扯开枕套一样撕开了${target}`, gong: `你像敲锣一样猛锤${target}`, pancake: `你把${target}拍得像煎饼一样扁`, anvil: `你像敲铁砧一样猛砸${target}` }
    return copies[comparison[2] ?? comparison[3]] + '！'.repeat(comparison[4].length)
  }
  const pounce = /^(.+?) pounces on ([^.!?]+)([.!]+)$/.exec(line)
  if (pounce && splitSentences(line).length === 1) return `${translateCapture(pounce[1])}猛扑向${translateCapture(pounce[2])}${pounce[3].replace(/!/g, '！').replace(/\./g, '。')}`
  const apparition = /^An? (\S+-headed hydra) appears\.$/.exec(line)
  if (apparition) return `${translateCapture(apparition[1])}出现了。`
  const dissipates = /^([^,.!?]+) dissipates\.$/.exec(line)
  const dissipating = dissipates && translateCombatActor(dissipates[1])
  if (dissipating) return `${dissipating}消散了。`
  for (const [suffix, zh] of combatEvents) {
    if (!line.endsWith(` ${suffix}`)) continue
    const name = line.slice(0, -suffix.length - 1)
    const subject = translateCapture(name)
    if (subject !== name) return subject + zh
  }
  if (/[.!]+$/.test(line) && splitSentences(line).length === 1) {
    for (const [prefix, zh] of attackEffects) {
      if (!line.startsWith(`${prefix} `)) continue
      const [, target, punctuation] = /^(.+?)([.!]+)$/.exec(line.slice(prefix.length + 1)) ?? []
      if (target) {
        return zh + effectTarget(target) + punctuation.replace(/!/g, '！').replace(/\./g, '。')
      }
    }
  }
  const steamCloud = /^(You are|You get) (engulfed in|in) a cloud of (scalding steam|steam)([.!])$/i.exec(line)
  if (steamCloud) {
    const punctuation = steamCloud[4] === '!' ? '！' : '。'
    return steamCloud[2].toLowerCase() === 'in'
      ? (steamCloud[3].toLowerCase() === 'steam' ? `你身处一团蒸汽中${punctuation}` : `你身处一团滚烫的蒸汽中${punctuation}`)
      : (steamCloud[3].toLowerCase() === 'steam' ? `你被一团蒸汽吞没了${punctuation}` : `你被一团滚烫的蒸汽吞没了${punctuation}`)
  }
  const breath = /^([^.!?]+) breathes (fire|flames|steam|metal splinters|dispelling energy|cold|poison|negative energy|lightning|frost) at ([^.!?]+)([.!]+)$/.exec(line)
  if (breath) {
    const effect: Record<string, string> = { fire: '火焰', flames: '火焰', steam: '蒸汽', 'metal splinters': '金属碎片', 'dispelling energy': '驱散能量', cold: '寒气', poison: '毒雾', 'negative energy': '负能量', lightning: '闪电', frost: '冰霜' }
    return `${translateCapture(breath[1])}朝${translateCapture(breath[3])}喷出${effect[breath[2]]}${breath[4].replace(/!/g, '！').replace(/\./g, '。')}`
  }
  const lightning = /^Lightning courses through (.+?)(!+)$/.exec(text.trim())
  if (lightning) return `闪电窜过${translateCapture(lightning[1])}${'！'.repeat(lightning[2].length)}`
  const reaction = /^(.+?) (vaporises!|looks drowsy\.\.\.|looks even sicker\.|looks more healthy\.|looks weaker\.)$/.exec(text.trim())
  if (reaction) {
    const subject = translateCapture(reaction[1])
    const reactions: Record<string, string> = { 'vaporises!': '蒸发了！', 'looks drowsy...': '看起来昏昏欲睡……', 'looks even sicker.': '看起来更虚弱了。', 'looks more healthy.': '看起来好些了。', 'looks weaker.': '看起来更弱了。' }
    if (subject !== reaction[1]) return subject + reactions[reaction[2]]
  }
  const burns = /^(.+?)[’']s fire resistance burns away\.$/.exec(text.trim())
  if (burns) return `${translateCapture(burns[1])}的火焰抗性被烧尽了。`
  const block = /^You block (.+?)[’']s attack\.$/.exec(text.trim())
  if (block) return `你挡住了${translateCapture(block[1])}的攻击。`
  const stab = /^You (skewer|spit|perforate) (.+?) like a (kebab|pig|sieve)(!+)$/.exec(text.trim())
  if (stab) {
    const target = translateCapture(stab[2])
    const line = stab[3] === 'kebab' ? `你像串烤肉一样串穿了${target}` : stab[3] === 'pig' ? `你像扎烤猪一样刺穿了${target}` : `你把${target}刺得像筛子一样满是洞`
    return line + '！'.repeat(stab[4].length)
  }
  const shot = /^You shoot an? (bolt|arrow|sling bullet|slug)\.$/.exec(line)
  if (shot) return `你射出一枚${projectileNames.get(shot[1])}。`
  const projectile = /^The (bolt|arrow|sling bullet|slug|javelin) ((?:(?:barely|closely|completely) )?misses|hits|burns|freezes|pierces through) (.+?)([.!]+)$/.exec(line)
  if (projectile && splitSentences(line).length === 1) {
    const target = effectTarget(projectile[3])
    const name = projectileNames.get(projectile[1]) ?? '标枪'
    return `${name}${projectileActions.get(projectile[2])}${target}${projectile[4].replace(/!/g, '！').replace(/\./g, '。')}`
  }
  const repeat = /^(.+[.!?]) x(\d+)$/.exec(text.trim())
  if (repeat) {
    const message = translateOne(repeat[1])
    if (message) return `${message} ×${repeat[2]}`
  }
  if (proseLookup) {
    // Log lines carry colour tags; the pairs are plain text.
    const plainForProse = text.replace(/<[^>]*>/g, '').trim()
    if (plainForProse.length > 8) {
      const prose = proseLookup(plainForProse)
      if (prose) return prose
    }
  }
  const plainText = text.replace(/<[^>]*>/g, '').trim()
  const divine = divineEffectMessage(plainText, t)
  if (divine) return divine
  const recast = /^Recast (.+?)(?: ability)?$/.exec(plainText)
  if (recast) return `重施：${tExact(recast[1])}`
  const optionsRead = /^Options read from "([^"\r\n]+)"\.$/.exec(plainText)
  if (optionsRead) return `已从「${optionsRead[1]}」读取设置。`
  const optionsUnreadable = /^Options file "([^"\r\n]+)" is not readable; using defaults\.$/.exec(plainText)
  if (optionsUnreadable) return `无法读取设置文件「${optionsUnreadable[1]}」；已使用默认设置。`
  if (plainText === 'Options file not found; using defaults.') return '未找到设置文件；已使用默认设置。'
  const shopEntrance = /^There is an entrance to (.+)['’]s (.+) here\.$/.exec(plainText)
  if (shopEntrance) return `这里是 ${shopEntrance[1]} 的${shopKind(shopEntrance[2])}入口。`
  const encounter = /^You encounter ([^.!?]+)\.$/.exec(plainText)
  if (encounter) {
    const unique = knownMonsterTitle(encounter[1])
    if (unique) return `你遭遇了${unique}。`
    const names = encounter[1].split(/,\s+(?:and\s+)?|\s+and\s+/)
    return `你遭遇了${names.map(encounterName).join('、')}。`
  }
  const unsafe = /^Marking area around (.+?) as unsafe for travelling\.$/.exec(plainText)
  if (unsafe) return `已将${encounterName(unsafe[1])}周围标记为自动旅行禁区。`
  const screech = /^(.+?) screech(?:es)?(?: (loudly))?!$/.exec(plainText)
  if (screech) {
    const name = translateCapture(screech[1])
    if (name !== screech[1]) return `${name}发出${screech[2] ? '响亮的' : '一声'}尖啸！`
  }
  const kill = /^You kill ([^.!?]+)([!.])$/.exec(plainText)
  if (kill) {
    const name = translateCapture(kill[1])
    if (name !== kill[1]) return `你杀死了${name}${kill[2] === '!' ? '！' : '。'}`
  }
  const monsterState = /^The (.+?) is (hurt|wounded|severely wounded|almost dead|near death|unhurt|dead)\.$/i.exec(plainText)
  if (monsterState) {
    const name = translateCapture(monsterState[1])
    const states: Record<string, string> = {
      hurt: '受了伤', wounded: '受了伤', 'severely wounded': '受了重伤',
      'almost dead': '奄奄一息', 'near death': '濒临死亡', unhurt: '毫发无伤', dead: '死了',
    }
    if (name !== monsterState[1]) return `${name}${states[monsterState[2].toLowerCase()] ?? ''}。`
  }
  const itemHere = /^You see here ([^.!?]+)\.$/.exec(plainText)
  if (itemHere) {
    return `你在这里看到${floorObject(itemHere[1])}。`
  }
  const foundFeature = /^Found ([^.!?]+)\.$/.exec(plainText)
  if (foundFeature) {
    const source = foundFeature[1]
    const stockShop = /^(.+?)['’]s (.+)$/.exec(source)
    if (stockShop && shopKind(stockShop[2]) !== stockShop[2]) return `发现了 ${stockShop[1]} 的${shopKind(stockShop[2])}。`
    const objects = source.split(/,\s+(?:and\s+)?|\s+and\s+(?=(?:an?|the|\d+)\s)/)
    if (objects.every(name => /^(?:an?|the|some|\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s/.test(name))) {
      return `发现了${objects.map(floorObject).join('、')}。`
    }
  }
  const gold = /^You now have (\d+) gold pieces? \(gained (\d+)\)\.$/.exec(plainText)
  if (gold) return `你现在有 ${gold[1]} 枚金币（获得 ${gold[2]} 枚）。`
  const noTarget = /^(No target in view|No reachable target in view)!$/.exec(plainText)
  if (noTarget) return noTarget[1] === 'No target in view' ? '视线内没有目标！' : '视线内没有可到达的目标！'
  if (/^Magic restored[.!]$/.test(plainText)) return '魔力已恢复。'
  // Aim rows are a structured line with equipment and status data; the generic
  // dictionary would match "Aim: %s" and leave the rest half-translated.
  if (/^(?:Aim|Confirm quaff): /.test(plainText)) {
    const aim = translateAimLine(plainText)
    if (aim) return aim
  }
  const searchPrompt = /^Search for what \[Enter for "([^"]*)", or \? for help\]\?\s*(.*)$/.exec(plainText)
  if (searchPrompt) return `搜索什么［回车沿用“${searchPrompt[1]}”，按 ? 查看帮助］？${searchPrompt[2]}`
  const goodbye = /^Goodbye, (.+)\.$/.exec(plainText)
  if (goodbye) return `再见，${goodbye[1]}。`
  const drinkNoEffect = /^Drinking this right now will have no effect: (.+)\.$/.exec(plainText)
  if (drinkNoEffect) {
    const reason: Record<string, string> = {
      'your magic is already full': '你的魔力已经全满',
      'you are already healthy enough': '你的伤势已经基本痊愈',
      'you are already hasted': '你已经处于加速状态',
    }
    const zh = reason[drinkNoEffect[1].toLowerCase()]
    if (zh) return `现在饮用不会产生效果：${zh}。`
  }
  // Rules whose subject is a monster/item name: the name needs the capture
  // translator, so they live here rather than in the static table.
  const NAMED_RULES: Array<[RegExp, (n: string) => string]> = [
    [/^(.+?) is destroyed!$/, (n) => `${translateCapture(n)}被摧毁了！`],
    [/^The (.+?) gazes fiercely through you!$/, (n) => `${translateCapture(n)}凶狠地凝视着你！`],
    [/^The (.+?) is no longer moving slowly\.$/, (n) => `${translateCapture(n)}不再缓慢移动。`],
    [/^You unwield your (.+)\.$/, (n) => `你收起了${translateCapture(n)}。`],
    [/^It is currently targeted by (.+)\.$/, (n) => `它正被${translateCapture(n)}锁定。`],
  ]
  // Spell names in prompts are proper nouns from the dictionary: translate them
  // when known, keep the English name otherwise (never guess).
  const castLine = /^(Casting|Aiming):\s*(.+?)\s*\((.+?);\s*(\d+)% risk of failure\)$/.exec(plainText)
  if (castLine) {
    const q: Record<string, string> = {
      safe: '安全', 'mildly dangerous': '稍有危险', dangerous: '危险',
      'quite dangerous': '相当危险', 'extremely dangerous': '极度危险',
    }
    const verb = castLine[1] === 'Casting' ? '施法' : '瞄准'
    return `${verb}：${translateCapture(castLine[2])}（${q[castLine[3].toLowerCase()] ?? castLine[3]}；失败率 ${castLine[4]}%）`
  }
  // Monster encounter details are emitted as a second log row, e.g.
  // "She is wielding a +5 dagger of holy wrath and carrying a wand of flame."
  // Translate each complete item name rather than relying on a static sentence
  // template whose captures vary with monster gender and equipment.
  const encounterGear = /^([^.!?]+?) (?:is|are) (wielding|wearing|carrying|quivering) (.+?)(?: and (wielding|wearing|carrying|quivering) (.+?))?\.$/.exec(plainText)
  if (encounterGear) {
    const pronouns: Record<string, string> = { He: '他', She: '她', It: '它', They: '它们' }
    const subject = pronouns[encounterGear[1]] ?? translateCapture(encounterGear[1])
    const verbs: Record<string, string> = { wielding: '手持', wearing: '装备着', carrying: '携带', quivering: '备有' }
    const first = floorObject(encounterGear[3])
    const second = encounterGear[5] ? floorObject(encounterGear[5]) : ''
    if (subject !== encounterGear[1] && first && (!encounterGear[5] || second)) {
      return `${subject}${verbs[encounterGear[2]]}${first}${second ? `，${verbs[encounterGear[4]]}${second}` : ''}。`
    }
  }
  // Wand activity names the monster but not the wand's item text.
  const zap = /^(.+?) zaps a wand\.$/.exec(plainText)
  if (zap) {
    const actor = translateCapture(zap[1])
    if (actor !== zap[1]) return `${actor}挥动了一根魔杖。`
  }
  // A few named monster taunts are quoted verbatim by the game engine.
  const taunt = /^(.+?) screams, [\"“]Me am play god![\"”]$/.exec(plainText)
  if (taunt) {
    const actor = translateCapture(taunt[1])
    if (actor !== taunt[1]) return `${actor}尖叫道：“我就是神！”`
  }
  const memorise = /^Memorise (.+?), consuming (\d+) spell levels? and leaving (\d+)\?$/.exec(plainText)
  if (memorise) {
    return `记忆${translateCapture(memorise[1])}，消耗 ${memorise[2]} 个法术等级，剩余 ${memorise[3]}？`
  }
  const addSpells = /^You add the spells (.+?) to your library\.$/.exec(plainText)
  if (addSpells) return `你把法术${translateCapture(addSpells[1])}加入了法术库。`
  // "Fragment what (e.g. wall or brittle monster)?: an ice beast (almost dead, …)"
  const fragment = /^Fragment what \(e\.g\. wall or brittle monster\)\?:\s*(.+)$/.exec(plainText)
  if (fragment) {
    const core = fragment[1].trim()
    const paren = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(core)
    if (paren) {
      const st = paren[2].split(',').map((s) => translateStatusWord(s.trim())).filter(Boolean)
      return `要碎裂什么（例如墙或脆弱怪物）？：${translateCapture(paren[1])}（${st.join('，')}）`
    }
    return `要碎裂什么（例如墙或脆弱怪物）？：${translateCapture(core)}`
  }
  // "Hit: +0 hand axe  11" — two captures, so it has its own branch.
  const hitRow = /^Hit: (.+?)\s{2,}(.+)$/.exec(plainText)
  if (hitRow) return `命中：${translateCapture(hitRow[1])}  ${hitRow[2]}`
  // Spell-panel lines whose skill name needs the capture translator.
  const spellTrain = /^With your current stats and equipment, training (.+?) to ([\d.]+) would reduce (?:your|the) failure rate to (\d+)%\. This would take about ([\d.]+) XLs?\.?$/.exec(plainText)
  if (spellTrain) {
    return `以你当前的属性和装备，把${translateCapture(spellTrain[1])}训练到 ${spellTrain[2]} 可将失败率降到 ${spellTrain[3]}%。这大约需要 ${spellTrain[4]} 个等级。`
  }
  const found = /^You found it on level (.+) of the (.+)\.$/.exec(plainText)
  if (found) return `你在${translateCapture(found[2])}第 ${found[1]} 层找到了它。`
  const taken = /^You took it off (.+) on level (\d+) of the (.+)\.$/.exec(plainText)
  if (taken) return `你在${translateCapture(taken[3])}第 ${taken[2]} 层从${translateCapture(taken[1])}身上取下了它。`
  const pray = /^You pray to (.+)\.$/.exec(plainText)
  if (pray) return `你向${translateCapture(pray[1])}祈祷。`
  // "The kobold is quivering stones." — quivered ammo, not the stone item.
  const quiver = /^(.+?) is quivering (.+)\.$/.exec(plainText)
  if (quiver) {
    const who = translateCapture(quiver[1])
    const ammo = translateCapture(quiver[2])
    if (who !== quiver[1] && ammo !== quiver[2]) return `${who}正备有${ammo}。`
  }
  const itemPower = /^At your current (.+) skills, it has a (\d+)% chance to deal up to (\d+) additional (.+) damage\.$/.exec(plainText)
  if (itemPower) {
    const dmg: Record<string, string> = {
      cold: '寒冷', fire: '火焰', poison: '毒素', acid: '酸', negative: '负能量',
      electricity: '电击', corrosion: '腐蚀',
    }
    return `以你当前的${translateCapture(itemPower[1])}技能，它有 ${itemPower[2]}% 几率造成最多 ${itemPower[3]} 点额外${dmg[itemPower[4].toLowerCase()] ?? itemPower[4]}伤害。`
  }
  const sustain = /^You can sustain at most (.+?) creatures? summoned by this spell\.$/.exec(plainText)
  if (sustain) {
    const NUMWORD: Record<string, string> = {
      one: '1', two: '2', three: '3', four: '4', five: '5',
      six: '6', seven: '7', eight: '8', nine: '9', ten: '10',
    }
    const n = NUMWORD[sustain[1].toLowerCase()] ?? sustain[1]
    return `你最多只能维持 ${n} 个由此法术召唤的生物。`
  }
  for (const [re, make] of NAMED_RULES) {
    const m = re.exec(plainText)
    if (m) return make(m[1])
  }
  // Generic "The yak gores your ice beast but does no damage." shape.
  const combat = translateCombat(plainText)
  if (combat) return combat
  // "Welcome, <name> the <race> <class>." / "Welcome back, …": the player name
  // is data and stays verbatim; race and class are translated word by word.
  const welcome = /^Welcome( back)?, (\S+?)(?: the ([^.]+))?\.(?:\s+(.*))?$/.exec(plainText)
  if (welcome) {
    const name = welcome[2]
    const raceClass = welcome[3]
    let label = ''
    if (raceClass) {
      const words = raceClass.split(/\s+/)
      const zh = words.map((w) => translateCapture(w))
      if (zh.every((z, i) => z !== words[i])) label = `（${zh.join('')}）`
    }
    let tail = ''
    const rest = welcome[4] ?? ''
    const known = /^Please select your (species|background)\.$/.exec(rest)
    if (known) tail = known[1] === 'species' ? '请选择你的种族。' : '请选择你的职业。'
    else if (rest) {
      const zh = t(rest)
      if (zh !== rest) tail = zh
    }
    return `${welcome[1] ? '欢迎回来' : '欢迎'}，${name}${label}。${tail}`
  }
  // A handful of narrow, high-value rules (weapon panel, monster stats, spell
  // prompts) win over the dictionary: they read the numbers and keep the order.
  const shopPrice = /^(\d+)\s+gold(?:\s+pieces)?\s+(.+)$/i.exec(plainText)
  if (shopPrice) {
    const unknown = /\s+\(unknown\)$/i.test(shopPrice[2])
    const item = translateItem(matcher!, shopPrice[2].replace(/\s+\(unknown\)$/i, ''), { loose: true })
    if (item) return `${item}${unknown ? '（未知）' : ''}（${shopPrice[1]} 金币）`
  }
  const ruled = matchTitle(plainText)
  if (ruled) return ruled
  // "A stone wall" / "A stone staircase leading down" — dungeon features.
  const feat = featureName(plainText)
  if (feat) return feat
  // "2 goblins" / "3 ball pythons" — monster count rows.
  const count = /^(\d+)\s+([A-Za-z][A-Za-z' -]+)$/.exec(plainText)
  if (count) {
    const noun = translateCapture(count[2].replace(/s$/, ''))
    if (noun !== count[2].replace(/s$/, '')) return `${count[1]} 个${noun}`
  }
  // Generic labels must not swallow subsequent events as an untranslated tail.
  // Let t() translate each complete sentence instead.
  if (splitSentences(plainText).length > 1) return null
  let r = lookup(matcher!, text, { allowLabels: true })
  if (r && r.args && r.tmpl) {
    // A capture that swallowed whole clauses means a generic template matched
    // ("You feel %s." against "You feel a surge of power! A chill wind …").
    // Reject it and let the sentence splitter try.
    if (r.args.some((a) => /[!?]|\w\.\s/.test(a))) r = null
  }
  if (r && r.args && r.tmpl) {
    // Rebuild with translated captures so "You see a +0 sling." does not come
    // out as "你看到 a +0 sling。". A capture that is still English (three or
    // more Latin letters) means the template cannot be completed: drop the hit
    // and keep the original line rather than print half a sentence.
    const args = r.args.map(translateCapture)
    // A capture that is still English (three or more Latin letters) means the
    // template cannot be completed. Exception: a known noun with an unknown
    // qualifier quarantined in parentheses ("（wobbling）小装置") — the sentence
    // stays Chinese and the unknown word is visibly isolated.
    const foreign = (a: string): boolean => {
      if (!/[A-Za-z]{3,}/.test(a)) return false
      const stripped = a.replace(/（[^）]*）/g, '').replace(/「[^」]*」/g, '')
      return /[A-Za-z]{3,}/.test(stripped)
    }
    if (args.some(foreign)) r = null
    else r = { out: fill(r.tmpl, args), key: r.key }
  } else if (r && r.labelTail !== undefined) {
    const translated = translatePlaceValue(r.labelTail)
    if (translated !== r.labelTail) r = { out: r.out.replace(r.labelTail, translated), key: r.key }
  }
  if (!r) {
    // Dynamic titles ("Gear: 1/52", "Casting: …") and item lists the engine
    // prints into the log ("g - a potion of magic").
    const plain = text.replace(/<[^>]*>/g, '').trim()
    const shopPrice = /^(\d+)\s+gold(?:\s+pieces)?\s+(.+)$/i.exec(plain)
    if (shopPrice) {
      const unknown = /\s+\(unknown\)$/i.test(shopPrice[2])
      const item = translateItem(matcher!, shopPrice[2].replace(/\s+\(unknown\)$/i, ''), { loose: true })
      if (item) r = { out: `${item}${unknown ? '（未知）' : ''}（${shopPrice[1]} 金币）`, key: 'shop' }
    }
    const aim = translateAimLine(plain)
    if (aim) r = { out: aim, key: 'aim' }
    const title = aim ? null : matchTitle(plain)
    if (title) r = { out: title, key: 'title' }
    else if (!r && /^\s*(?:\([^)]\)|[A-Za-z0-9*!?])\s+[-+#$]\s+/.test(plain)) {
      const item = translateItem(matcher!, plain, { loose: true })
      if (item) r = { out: item, key: 'item' }
    }
  }
  if (!r && !/^The\s/i.test(plainText)) {
    // 0.35 dropped the leading article on a few messages ("Acid dripping from
    // the walls corrodes you." vs the 0.34 key "The acid dripping…"). Exact
    // keys only: a template match would see the whole line as its noun slot.
    const withThe = lookup(matcher!, `The ${plainText}`, {})
    if (withThe && !withThe.args && withThe.labelTail === undefined) r = withThe
  }
  if (!r && text.includes('\n') && text.split('\n').length <= 8) {
    // Multi-line titles/headers: translate line by line, keep the rest.
    let changed = false
    const joined = text
      .split('\n')
      .map((line) => {
        if (!line.trim()) return line
        const one = lookup(matcher!, line, { allowLabels: true })
        if (!one) return line
        changed = true
        return one.out
      })
      .join('\n')
    if (changed) r = { out: joined, key: 'lines' }
  }
  return r ? r.out : null
}

/** Whole-string translation of a game line (message log, menu row, title). */
export function t(text: string): string {
  if (lang !== 'zh' || !matcher || !text) return text
  if (!/[A-Za-z]/.test(text)) return text
  const hit = cache.get(text)
  if (hit !== undefined) {
    // Count every occurrence of a miss, not just the first computation.
    if (hit == null) noteMiss(text)
    return hit ?? text
  }

  let out = translateOne(text)
  if (out == null) {
    // Compound messages ("The rat squeaks loudly. You hear a shout!") arrive as
    // one string. Translate all sentences or none: a partial line would be
    // half English, which the display contract forbids.
    const parts = splitSentences(text)
    if (parts.length > 1) {
      const translated = parts.map((p) => translateOne(p))
      if (translated.every((one) => one != null)) out = translated.join('')
    }
  }
  // Exclamations: "The yak gores you!" — retry the same sentence as a plain
  // statement, then put the emphasis back.
  if (out == null && /!+$/.test(text)) {
    const alt = translateOne(text.replace(/!+$/, '.'))
    if (alt != null) out = alt.replace(/。$/, '！')
  }

  cache.set(text, out ?? null)
  if (out == null) noteMiss(text)
  if (cache.size > CACHE_MAX) {
    // Cheap eviction: drop the oldest quarter (Map preserves insertion order).
    let n = CACHE_MAX / 4
    for (const k of cache.keys()) {
      cache.delete(k)
      if (--n <= 0) break
    }
  }
  return out ?? text
}

/** Exact dictionary lookup for display adapters that must not alter markup or template structure. */
export function tExact(text: string): string {
  if (lang !== 'zh' || !matcher || !text) return text
  return matcher.exact.get(text) ?? text
}

/**
 * The item grammar's "quarantine the unknown qualifier" fallback is only safe
 * for names. A sentence that happens to end in a known noun ("… a target for
 * Shapeshifting.") would otherwise be shredded into "（to）（set）…变形术", and
 * the plural rule turns the article "as" into "a" → 一阵. Keep the fallback to
 * a single short, punctuation-free name-shaped string.
 */
function looksLikeItemName(s: string): boolean {
  if (!s || s.length > 80) return false
  if (/[;:,.!?]/.test(s)) return false
  const words = s.trim().split(/\s+/)
  return words.length >= 2 && words.length <= 8
}

/** Item/monster names: tries the item grammar after the plain lookup. */
export function tItem(text: string): string {
  if (lang !== 'zh' || !matcher || !text) return text
  if (!/[A-Za-z]/.test(text)) return text
  const key = `item:${text}`
  const hit = cache.get(key)
  if (hit !== undefined) return hit ?? text
  let out: string | null = null
  const plainText = text.replace(/<[^>]*>/g, '').trim()
  const scroll = /\bscrolls?\b/i.test(plainText) ? translateScroll(matcher, plainText) : null
  if (scroll) {
    cache.set(key, scroll)
    return scroll
  }
  const priceRow = /^(\S\s*[-+#$]\s+)?(\d+)\s+gold(?:\s+pieces)?\s+(.+)$/i.exec(plainText)
  if (priceRow) {
    const unknown = /\s+\(unknown\)$/i.test(priceRow[3])
    const item = translateItem(matcher, priceRow[3].replace(/\s+\(unknown\)$/i, ''), { loose: true })
    if (item) out = `${priceRow[1] ?? ''}${item}${unknown ? '（未知）' : ''}（${priceRow[2]} 金币）`
  }
  const rawShopPrice = /^(\d+)\s+gold(?:\s+pieces)?\s+(.+)$/i.exec(plainText)
  if (rawShopPrice) {
    const unknown = /\s+\(unknown\)$/i.test(rawShopPrice[2])
    const item = translateItem(matcher, rawShopPrice[2].replace(/\s+\(unknown\)$/i, ''), { loose: true })
    if (item) out = `${item}${unknown ? '（未知）' : ''}（${rawShopPrice[1]} 金币）`
  }
  // Acquirement gold row: "a - 500 gold pieces (you have 123 gold)"
  const acqGold = /^(\S\s*[-+#$]\s+)?(\d+)\s+gold(?:\s+pieces)?\s+\(you have (\d+) gold\)$/i.exec(plainText)
  if (acqGold) {
    out = `${acqGold[1] ?? ''}${acqGold[2]} 枚金币（你现有 ${acqGold[3]} 金币）`
  }
  // Inventory category rows: "Potions        (go to first with !)".
  const cat = /^(.+?)\s{2,}\(go to first with (.+)\)$/.exec(plainText)
  if (cat) {
    const head = matcher.exact.get(cat[1])
    if (head) out = `${head}（${cat[2]} 跳到第一项）`
  }
  // A row with a hotkey prefix ("g - a potion") must go through the grammar,
  // which re-attaches the prefix; the plain lookup would drop it.
  if (!out && (/^\s*(?:\([^)]\)|[A-Za-z0-9*!?])\s+[-+#$]\s+/.test(plainText) ||
    /^(?:(?:an?|the|cursed|[+-]\d+)\s+)*(?:pair of\s|(?:ring|amulet|wand) (?:of |\())/i.test(plainText))) {
    out = translateItem(matcher, plainText, { loose: true })
  }
  if (!out) {
    const plain = lookup(matcher, text, {})
    out = plain ? plain.out : null
  }
  const labelledScroll = /^(?:(?:an?|the|\d+)\s+)?scrolls?\s+labell?ed\s+\S/i.test(plainText)
  if (!out && (labelledScroll || looksLikeItemName(plainText) || /\{[^{}]+\}(?:\s+\([^()]+\))?[.。]?$/.test(plainText))) {
    out = translateItem(matcher, plainText, { loose: looksLikeItemName(plainText) })
  }
  if (!out) out = matchTitle(plainText)
  cache.set(key, out)
  return out ?? text
}

/** PocketZot's own UI strings (exact match only). */
export function tLabel(text: string): string {
  if (lang !== 'zh' || !text) return text
  const trimmed = text.trim()
  const action = ({
    'Attack new target': '攻击新目标', 'Stop attacking': '停止攻击', 'Retreat!': '撤退！',
    'Guard the area': '守住此处', 'Follow me': '跟我来', 'Shout!': '大喊！',
    'Join religion': '信奉此神', 'likes it when you explore': '喜欢你探索世界',
    'Next section': '下一节', 'Previous section': '上一节', 'Page down': '下一页', 'Page up': '上一页',
  } as Record<string, string>)[trimmed]
  if (action) return action
  // Dynamic own-UI labels that a static dictionary cannot key.
  const del = /^Delete in (\d+)$/.exec(trimmed)
  if (del) return text.replace(trimmed, `再按 ${del[1]} 次删除`)
  const actions = /^Actions for (.+)$/.exec(trimmed)
  if (actions) return text.replace(trimmed, `${actions[1]} 的操作`)
  const hit = UI_ZH[trimmed]
  if (!hit) return text
  // Keep the surrounding whitespace so inline layouts don't collapse.
  return text.replace(trimmed, hit)
}

/**
 * True when the UI table owns this exact string — even if the mapped value is
 * identical ("English" stays "English"). Without this the game dictionary
 * would translate it ("English" → 中文, a language-menu entry).
 */
export function hasUiLabel(text: string): boolean {
  return Object.prototype.hasOwnProperty.call(UI_ZH, text.trim())
}

/** Menu-footer nav keyhelp: a closed vocabulary, applied word-wise. */
const SHOP_SORT_ZH: Record<string, string> = { type: '类型', price: '价格', name: '名称', default: '默认' }
const SPELL_MODE_ZH: Record<string, string> = {
  cast: '施法', memorise: '记忆', describe: '描述', hide: '隐藏', show: '显示', imbue: '灌注', adjust: '调整',
}
const SPELL_HEAD_ZH: Record<string, string> = {
  Type: '学派', Failure: '失败率', Level: '等级', Power: '威力', Damage: '伤害', Range: '射程', Noise: '噪音',
}
const MORE_WORDS: Array<[RegExp, string]> = [
  [/\baccept\s*\((\d+) chosen\)/gi, '确认（已选 $1 项）'],
  [/\bletters toggle\b/gi, '字母键切换'],
  [/\bput on\b/gi, '戴上'],
  [/\btake off\b/gi, '脱下'],
  [/\bunequip\b/gi, '卸下'],
  [/\bequip\b/gi, '装备'],
  [/\bunwield\b/gi, '收起'],
  [/\bwield\b/gi, '持握'],
  [/\bwear\b/gi, '穿戴'],
  [/\bremove\b/gi, '摘下'],
  [/\bChoose to examine item\b/gi, '选择要查看的物品'],
  [/\bchoose item\b/gi, '选择物品'],
  [/\bdescribe selected\b/gi, '查看所选项'],
  [/\bmark item for purchase\b/gi, '标记购买'],
  [/\bput item on shopping list\b/gi, '加入购物清单'],
  [/\bselect all\b(?! with)/gi, '全选'],
  [/\bdeselect all\b/gi, '取消全选'],
  [/\bdelete\b/gi, '删除'],
  [/\bquaff\b/gi, '饮用'],
  [/\bread\b/gi, '阅读'],
  [/\bevoke\b/gi, '发动'],
  [/\bmemorize\b/gi, '记忆'],
  [/\bbuy marked items\b/gi, '购买已标记物品'],
  [/\bbuy shopping list\b/gi, '购买购物清单'],
  [/\bselect gizmo to assemble\b/gi, '选择要组装的小装置'],
  [/\bselect item for acquirement\b/gi, '选择要获取的物品'],
  [/\bexamine gizmo\b/gi, '查看小装置'],
  [/\bexamine items?\b/gi, '查看物品'],
  [/\bexamine\b/gi, '查看'],
  [/\bassemble\b/gi, '组装'],
  [/\bacquire\b/gi, '获取'],
  [/\bgizmo\b/gi, '小装置'],
  [/\btoggle spell headers\b/gi, '切换法术栏标题'],
  [/\bSelect a spell to describe\b/gi, '选择法术查看描述'],
  [/\bSelect a spell to cast\b(?! with Divine Exegesis)/gi, '选择要施放的法术'],
  [/\bMemorise\b/gi, '记忆'],
  [/\bImbue\b/gi, '灌注'],
  [/\bCast(?=\s*\||\s*$)/gi, '施法'],
  [/\bDescribe\b/gi, '描述'],
  [/\bHide\b/gi, '隐藏'],
  [/\bShow\b/gi, '显示'],
  [/\bspell levels left\b/gi, '个法术等级可用'],
  [/\bpage down\b/gi, '下翻页'],
  [/\bpage up\b/gi, '上翻页'],
  [/\bselect all with\b/gi, '全选：'],
  [/\btoggle selected\b/gi, '切换选择'],
  [/\bselect\b/gi, '选择'],
  [/\bdescribe\b/gi, '描述'],
  [/\bsearch\b/gi, '搜索'],
  [/\bexit\b/gi, '退出'],
  [/\bclose\b/gi, '关闭'],
  [/\bhelp\b/gi, '帮助'],
  [/\btravel\b/gi, '前往'],
  [/\bmove target\b/gi, '移动目标'],
  [/\bget item\b/gi, '拾取物品'],
  [/\bbuy\b/gi, '购买'],
  [/\bsell\b/gi, '出售'],
  [/\btoggle\b/gi, '切换'],
  [/\bsort\b/gi, '排序'],
  [/\bgold\b/gi, '金币'],
  [/\bitems\b/gi, '物品'],
  [/\bitem\b/gi, '物品'],
]

export function tMore(text: string, tag?: string): string {
  if (lang !== 'zh' || !text) return text
  // Work on visible runs only. Hotkey labels in brackets and tag names are not prose.
  return text.split('\n').map(line => {
    // Spell search prints the player's query as the final field on its line.
    const matches = line.indexOf('Matches: ')
    const source = matches < 0 ? line : line.slice(0, matches)
    const query = matches < 0 ? '' : '匹配：' + line.slice(matches + 'Matches: '.length)
    return source.split(/(<\/?(?:bg:)?[a-z]+>|\[[^\]\n]{1,12}\])/i).map((run, i) => {
      if (i % 2) return run === '[top]' ? '[顶部]' : run === '[bot]' ? '[底部]' : run
      if (tag === 'actions') return run.replace(/\b(inventory|all spells|all abilities|focus mode|off|on)\b/g, word => QUIVER_HELP_ZH[word])
      return localizeMoreRun(run)
    }).join('') + query
  }).join('\n')
}

const QUIVER_HELP_ZH: Record<string, string> = {
  inventory: '背包', 'all spells': '全部法术', 'all abilities': '全部能力',
  'focus mode': '专注模式', off: '关', on: '开',
}

function localizeMoreRun(text: string): string {
  const plain = text.replace(/<[^>]*>/g, '').trim()
  if (plain === '--more--') return text.replace('--more--', '--继续--')
  if (plain === '[Y]es or [N]o only, please.') {
    return text.replace('[Y]es or [N]o only, please.', '请只回答是 [Y] 或否 [N]。')
  }
  let out = text
    .replace(/\btoggle between ability selection and description\./gi, '在选择能力与查看说明之间切换。')
    .replace(/\b(Acquire|Assemble)\s+([^?]+)\?\s*\(([yY]\/N)\)/g, (_all, verb: string, item: string, yn: string) => {
      const zhItem = tItem(item.trim())
      return `${verb === 'Assemble' ? '组装' : '获取'}${zhItem}？（${yn}）`
    })
    .replace(/\bHit any key to exit\b/gi, '按任意键退出')
    .replace(/\bPress any key to continue\b/gi, '按任意键继续')
    .replace(/\bsort \((type|price|name|default)\)/gi, (_all, order: string) => `排序（${SHOP_SORT_ZH[order.toLowerCase()]}）`)
    .replace(/\bPurchase items( in shopping list)? for (\d+) gold\?( This will use your shop voucher\.)?/g,
      (_all, list, gold, voucher) => `花费 ${gold} 金币购买${list ? '购物清单中的' : '所选'}物品吗？${voucher ? '这将使用购物券。' : ''}`)
    .replace(/You don't have enough money\./g, '你的金币不足。')
    .replace(/\b(\d+) spells? hidden\b/gi, '已隐藏 $1 个法术')
    .replace(/\bclear(?=\s*$)/g, '清除')
    .replace(/\bSearch for what\? \(regex\)/g, '搜索什么？（正则表达式）')
    .replace(/\b(?:Casting|Select a spell to cast) with Divine Exegesis: (\d+) MP available\b/g, '神圣释经：可用 $1 点法力')
    .replace(/\bSelect a spell to imbue your Spellspark Servitor with:/g, '选择要灌注给法术仆从的法术：')
    .replace(/\bI'll put (it|them|some of them) outside for you\./g, (_all, items: string) =>
      `我会把${items === 'it' ? '它' : items === 'them' ? '它们' : '其中一些'}放在外面。`)
    .replace(/\bYou have (\d+) gold pieces?( and a voucher)?(\.|(?=\s*$))/gi,
      (_all, gold, voucher) => `你现有 ${gold} 枚金币${voucher ? '和一张购物券' : ''}。`)
    .replace(/\bAfter the purchase, you will have (\d+) gold pieces?\./gi, '购买后还剩 $1 枚金币。')
    .replace(/\bYou are short (\d+) gold pieces? for the purchase\./gi, '你还差 $1 枚金币才能购买。')
    .replace(/\bPurchasing will use your shop voucher and (\d+) gold pieces?\./gi, '购买将使用你的购物券和 $1 枚金币。')
  for (const [re, zh] of MORE_WORDS) out = out.replace(re, zh)
  // Page's spell-menu status line is a count, not a generic footer keyword.
  out = out.replace(/\b(\d+)\s+spell levels? left\b/i, '$1 个法术等级可用')
  return out
}

function shopKind(kind: string): string {
  if (kind === 'Tiny Tomes') return '小小书坊'
  const kinds: Record<string, string> = { 'General Store': '杂货店', Weapon: '武器店', Armour: '护甲店', Jewellery: '首饰店', Wand: '魔杖店', Book: '书店', Food: '食品店', 'Removed Food': '食品店', Potion: '药水店', Scroll: '卷轴店', 'Magic Scroll': '卷轴店', 'Antique Weapon': '古董武器店', 'Antique Armour': '古董护甲店', 'Assorted Antiques': '古董杂货店', Distillery: '药水店', Gadget: '道具店' }
  return kinds[kind] ?? kinds[kind.replace(/ (?:Shoppe|Boutique|Emporium|Shop)$/, '')] ?? t(kind)
}

function translateRole(role: string): string {
  const direct = t(role)
  if (direct !== role) return direct
  // "Minotaur Berserker" / "Deep Elf Fire Elementalist" -> split into species + background.
  const words = role.split(/\s+/)
  for (let i = 1; i < words.length; i++) {
    const left = words.slice(0, i).join(' ')
    const right = words.slice(i).join(' ')
    const zl = t(left)
    const zr = t(right)
    if (zl !== left && zr !== right) return `${zl}${zr}`
  }
  return role
}

const NEWGAME_PROMPTS_ZH: Record<string, string> = {
  'Please select your species.': '请选择你的种族。',
  'Please select your background.': '请选择你的职业。',
  'Please select your weapon.': '请选择你的武器。',
  'You have a choice of weapons.': '你可以选择一把初始武器。',
  'You have a choice of spells.': '你可以选择初始法术。',
  'Please select a map.': '请选择一张地图。',
  'Select a game seed': '选择游戏种子',
  'Choose a custom seed for your game.': '为你的游戏选择自定义种子。',
}

function translateNewgamePrompt(plain: string): string {
  const hit = NEWGAME_PROMPTS_ZH[plain]
  if (hit) return hit
  const direct = t(plain)
  return direct !== plain ? direct : plain
}

/** Dynamic titles (gear slots, casting, prompts) that have no dictionary key. */
export function tTitle(text: string): string {
  if (lang !== 'zh') return text
  const plain = text.replace(/<[^>]*>/g, '').trim()
  const dangerEquip = /^Spend multiple turns changing equipment while (?:an?|the) (.+?) is nearby\?$/i.exec(plain)
  if (dangerEquip) {
    const nearby = translateCapture(dangerEquip[1])
    return `更换装备期间附近有${nearby}，要消耗多个回合吗？`
  }
  const nearbyTurns = /^Spend (multiple|several) turns (.+?) while (?:an?|the) (.+?) is nearby\?$/i.exec(plain)
  if (nearbyTurns) {
    const number = nearbyTurns[1].toLowerCase() === 'multiple' ? '多个' : '好几个'
    const activity = ({ changing: '更换', identifying: '鉴定', enchanting: '附魔', dropping: '丢下', picking: '拾取' } as Record<string, string>)[nearbyTurns[2].split(/\s+/)[0].toLowerCase()]
    const noun = ({ equipment: '装备', items: '物品', gear: '装备' } as Record<string, string>)[nearbyTurns[2].split(/\s+/).at(-1)!.toLowerCase()]
    const actor = translateCapture(nearbyTurns[3])
    if (activity && noun) return `附近有${actor}，${activity}${noun}要消耗${number}回合，确定继续吗？`
  }
  const ability = plain.match(/^(.+?) ability$/i)
  if (ability) {
    const known = tExact(ability[1])
    if (known !== ability[1]) return known
  }
  const spellHeader = /^(Your )?Spells \((cast|memorise|describe|hide|show|imbue|adjust)\)((?: {2,}(?:Type|Failure|Level|Power|Damage|Range|Noise))*)$/i.exec(plain)
  if (spellHeader) {
    const columns = spellHeader[3].replace(/\w+/g, key => SPELL_HEAD_ZH[key] ?? key)
    return `${spellHeader[1] ? '你的' : ''}法术（${SPELL_MODE_ZH[spellHeader[2].toLowerCase()]}）${columns}`
  }
  const spellTrain = /^With your current stats and equipment, training (.+?) to ([\d.]+) would reduce (?:your|the) failure rate to (\d+)%\. This would take about ([\d.]+) XLs?\.?$/.exec(plain)
  if (spellTrain) {
    const skill = t(spellTrain[1])
    if (skill !== spellTrain[1]) return `以你当前的属性和装备，把${skill}训练到 ${spellTrain[2]} 可将失败率降到 ${spellTrain[3]}%。这大约需要 ${spellTrain[4]} 个等级。`
  }
  // "A six-headed hydra." — a count-word prefix + monster noun.
  const NUM: Record<string, string> = {
    one: '一', two: '二', three: '三', four: '四', five: '五',
    six: '六', seven: '七', eight: '八', nine: '九', ten: '十',
  }
  const hydra = /^(?:a|an|the)\s+(one|two|three|four|five|six|seven|eight|nine|ten)-headed hydra\.?$/i.exec(plain)
  if (hydra) return `${NUM[hydra[1].toLowerCase()]}头九头蛇`
  const feat = featureName(plain)
  if (feat) return feat
  const shop = /^Welcome to (.+?)[’']s (.+?)!(?: What would you like(?: to do)?\?)?$/i.exec(plain)
  if (shop) {
    return `欢迎光临${shop[1]}的${shopKind(shop[2])}！想买点什么？`
  }
  const namedShop = /^Welcome to (.+)! What would you like(?: to do)?\?$/i.exec(plain)
  if (namedShop) return `欢迎光临 ${namedShop[1]}！你想做什么？`
  const shoppingList = /^Shopping list: (\d+) items?, total cost (\d+) gold pieces?$/i.exec(plain)
  if (shoppingList) return `购物清单：${shoppingList[1]} 件物品，共 ${shoppingList[2]} 金币`
  // "Welcome, crawler the Minotaur. Please select your background."
  const welcome = /^Welcome, (\S+)(?: the ([^.]+))?\.(?:\s+(.+))?$/.exec(plain)
  if (welcome) {
    const role = welcome[2] ? translateRole(welcome[2]) : ''
    const head = role ? `欢迎，${welcome[1]}（${role}）。` : `欢迎，${welcome[1]}。`
    if (!welcome[3]) return head
    const tail = translateNewgamePrompt(welcome[3])
    return `${head}${tail}`
  }
  // "You are a Naga Reaver." (newgame-random-combo prompt)
  const youAre = /^You are an? ([^.]+)\.$/.exec(plain)
  if (youAre) {
    const role = translateRole(youAre[1])
    if (role !== youAre[1]) return `你是一名${role}。`
  }
  if (NEWGAME_PROMPTS_ZH[plain]) return NEWGAME_PROMPTS_ZH[plain]
  // New-game subchoices use the combined role name as their tab label
  // ("Deep Elf Conjurer"), while the dictionary stores species and background
  // separately. Translate both halves without changing the original key.
  const roleParts = plain.match(/^(.+?)\s+(Berserker|Conjurer|Fighter|Gladiator|Hunter|Monk|Reaver|Warper|Wizard|Fire Elementalist|Ice Elementalist|Air Elementalist|Earth Elementalist|Venom Mage|Summoner|Necromancer|Enchanter|Hedge Wizard)$/)
  if (roleParts) {
    const species = t(roleParts[1])
    const background = t(roleParts[2])
    if (species !== roleParts[1] || background !== roleParts[2]) return `${species}${background}`
  }
  const out = matchTitle(plain)
  if (out) return out
  // Menu-style title with the hotkey baked in: "a - a +0 robe (worn)."
  const noHot = plain.replace(/^\s*(?:\([^)]\)|[A-Za-z0-9*!?])\s+[-+#$]\s+/, '')
  const asItem = matcher && (noHot !== plain || /^(?:a|an|the) [+-]\d+ /i.test(plain))
    ? translateItem(matcher, noHot) : null
  if (asItem) return asItem
  const direct = t(plain)
  if (direct !== plain) return direct
  // "A sky beast." / "an endoplasm" — the article is engine framing, not part
  // of the name.
  const bare = plain.replace(/^(?:a|an|the)\s+/i, '').replace(/\.\s*$/, '').trim()
  if (bare && bare !== plain) {
    const hit = t(bare)
    if (hit !== bare) return hit
  }
  return t(text)
}

export function __resetForTests(): void {
  matcher = null
  loading = null
  cache.clear()
  lang = 'en'
}
