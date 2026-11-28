import { afterEach, describe, expect, it } from 'vitest'
import { cutRow, rowLength, wrapRow } from '../src/grid/rows'
import { setLang, tMore } from '../src/i18n'
import { choiceLabel, describeDisplay, displayProse, menuLabel, menuTitle, newgameTitle } from '../src/i18n/game-display'
import { consoleHtml } from '../src/console-text'
import { audioStatusText, gameChoice, offlineState, shellText } from '../src/i18n/shell'
import { gameMessageText, translateMessageHistory } from '../src/i18n/messages'
import { skillLine } from '../src/i18n/skills'
import { crtPlainText, scrapeCrt } from '../src/crt-scrape'
import { promptText } from '../src/i18n/prompts'

afterEach(() => setLang('en'))

describe('Chinese preview', () => {
  it('keeps OSP progress and validation counts in both languages', async () => {
    const ready = '3111 sound rules ready; 36 invalid or missing rules skipped.'
    await setLang('zh')
    expect(audioStatusText('Downloading OSP… 12.5 MB')).toContain('12.5 MB')
    expect(audioStatusText(ready)).toBe('已加载 3111 条音效规则，已跳过 36 条无效或缺失的规则。')
    expect(audioStatusText('OSP download failed (502)')).toContain('HTTP 502')
    await setLang('en')
    expect(audioStatusText(ready)).toBe(ready)
  })

  it('translates identified potion labels and Ashenzari binding ability details', async () => {
    await setLang('zh')
    expect(menuLabel('e - a potion (enlightenment) ×2', '', 'inventory'))
      .toBe('e - 药水（启明）×2')
    expect(menuLabel('o - a potion (moonshine) ×3', '', 'inventory'))
      .toBe('o - 药水（月光）×3')
    const raw = 'Binds a chosen equipped item to the wearer in exchange for a sliver of Ashenzari\'s knowledge. Items bound in this way can no longer be enchanted or modified by most means, and cannot be removed without shattering them.'
    const page = describeDisplay('describe-ability', 'Ritual of Binding ability', raw)
    expect(page.title).toBe('束缚仪式')
    expect(page.body).toContain('以一丝艾申札利的知识为代价')
    expect(page.body).not.toContain('Binds a chosen')
  })

  it('translates new-game species prose and combined background labels', async () => {
    await setLang('zh')
    expect(displayProse('Large, robust, and extremely fond of drinking, Oni make capable brawlers and spellcasters and gain extra benefits from healing potions.'))
      .toContain('鬼体形高大强健')
    expect(choiceLabel('Tab - Deep Elf Conjurer')).toBe('Tab - 精灵咒法师')
    await setLang('en')
    expect(choiceLabel('Tab - Deep Elf Conjurer')).toBe('Tab - Deep Elf Conjurer')
  })

  it('localizes live spell library messages without changing prompt keys or channels', async () => {
    const addition = '<lightgreen>You add the spells Magic Dart and Blink to your library.</lightgreen>'
    const casting = 'Cast which spell? (? or * to list) '
    const unavailable = 'You cannot currently memorise any of the available spells because you cannot use those schools of magic.'
    await setLang('zh')
    expect(gameMessageText(addition, 0)).toBe('<lightgreen>你将魔法飞弹、闪烁加入了法术库。</lightgreen>')
    expect(gameMessageText(casting, 0)).toBe('要施放哪个法术？（按 ? 或 * 列出法术） ')
    expect(gameMessageText(unavailable, 0)).toBe(promptText(unavailable))
    expect(promptText(unavailable)).toContain('无法记忆')
    expect(gameMessageText(addition, 32)).toBe(addition)
    await setLang('en')
    expect(gameMessageText(addition, 0)).toBe(addition)
    expect(gameMessageText(casting, 0)).toBe(casting)
  })

  it('localizes monster spell details without dropping the live monster data or colors', async () => {
    await setLang('zh')
    const raw = 'First source paragraph.\n\nAnother English paragraph.\nRange : @---->\nDefences : AC (x3)\n\n<magenta>This spell cannot be performed via Aphotic Marionette.</magenta>\nChance to defeat your Will: 37%'
    const body = describeDisplay('describe-spell', 'Magic Dart', raw).body
    expect(body).not.toContain('Another English paragraph.')
    expect(body).toContain('射程：@---->')
    expect(body).toContain('防御：护甲 (x3)')
    expect(body).toContain('<magenta>无法通过暗影傀儡施放此法术。</magenta>')
    expect(body).toContain('击破你意志的几率：37%')
    expect(gameMessageText('You already know that spell!', 0)).toBe('你已经掌握那个法术了！')
    expect(gameMessageText('You already know that spell!', 32)).toBe('You already know that spell!')
    await setLang('en')
    expect(describeDisplay('describe-spell', 'Magic Dart', raw).body).toBe(raw)
  })
  it('replaces all Dragon Veins prose but keeps the runtime stats and coloured failure rate', async () => {
    const body = 'Allows the caster to tap into ley lines.\n\nFire (West): Prioritises enemies with the least health.\n\nYou may channel from up to two of these dragon veins before the spell expires.\nLevel: 3        Schools: Fire/Ice/Earth/Air        Fail: 22% <darkgrey>(40%)</darkgrey>\n\nDamage: 3d(4/4/4/2) [Fire/Ice/Earth/Air] (max 3d(15/15/13/11)\n[Fire/Ice/Earth/Air])\nDefences: AC\nResists: None\nChance to defeat your Will: 42%'
    await setLang('zh')
    const shown = describeDisplay('describe-spell', 'Dragon Veins', body).body
    expect(shown.match(/火（西）/g)).toHaveLength(1)
    expect(shown).not.toMatch(/Prioritises|You may channel|Fire\/Ice|Defences|Resists/)
    expect(shown).toContain('失败率：22% <darkgrey>(40%)</darkgrey>')
    expect(shown).toContain('3d(4/4/4/2) [火/冰/土/气] (最高 3d(15/15/13/11) [火/冰/土/气])')
    expect(shown).toContain('击破你意志的几率：42%')
    await setLang('en')
    expect(describeDisplay('describe-spell', 'Dragon Veins', body).body).toBe(body)
  })

  it('localizes generated book names consistently without consuming prices, shortcuts or owners', async () => {
    await setLang('zh')
    const titles = ['the Atlas of Thermatology', 'the Catalogue of the Nimbus', 'Continuing Wizardry', 'the Elucidation of Lost Power', 'the Elucidation of Spellcasting', 'the Encyclopedia of Execration', "Sif Muna's Encyclopedia of United Wildfire", 'the Textbook on Air']
    for (const name of titles) {
      const row = menuLabel(`<red>b - </red><lightgrey>361 gold  ${name}</lightgrey>`, '', 'shop')
      const detail = describeDisplay('describe-item', `b - ${name}`, '').title
      expect(row).toContain(`<red>b - </red><lightgrey>361 金币  ${detail.slice(4)}</lightgrey>`)
      expect(detail).toMatch(/《[^》]+》/)
    }
    expect(menuLabel("200 gold Eroth's Atlas of Thermatology", '', 'shop')).toBe('200 金币 Eroth的《热能魔法图谱》')
    expect(menuLabel("200 gold Boris' Atlas of Thermatology", '', 'shop')).toBe('200 金币 Boris的《热能魔法图谱》')
  })

  it('keeps engine-selected book scent and spell lists and localizes live spell effect rows', async () => {
    await setLang('zh')
    const title = 'the book of the wilderness'
    const body = 'A book holding lore ripped from distant and untamed lands.'
    const book = describeDisplay('describe-item', title, `${body}\n\nIt smells distressingly musty.\n\nSPELLSET_PLACEHOLDER`).body
    expect(book).toContain('它有股难闻的霉味。')
    expect(book).toContain('SPELLSET_PLACEHOLDER')
    expect(book).not.toContain('musty')
    expect(describeDisplay('describe-item', title, body).body).not.toContain('霉味')
    const spell = describeDisplay('describe-spell', 'Blink', 'It moves you.\nLevel: 2        School: Translocation\n\nCooldown: 5 turns (max power: 3)\nDefences : AC (50%), EV\nResists : rC (50%), rElec\nAccuracy: <yellow>+++</yellow>').body
    expect(spell).toContain('冷却：5 回合 (最大威力时： 3)')
    expect(spell).toContain('防御：护甲 (50%), 闪避')
    expect(spell).toContain('抗性：寒抗 (50%), 电抗')
    expect(spell).toContain('命中：<yellow>+++</yellow>')
  })
  it('keeps boots and gloves enchantments and qualifiers in the inventory and the detail popup', async () => {
    const boots = 'g - a +1 pair of boots.'
    const gloves = 'h - a +2 pair of gloves of dexterity (worn).'
    const unidentified = 'i - a pair of embroidered boots.'
    const artefact = 'o - the cursed +0 pair of gloves of the Revealing Sun (worn) {Elem, Bglg}'
    await setLang('zh')
    expect(describeDisplay('describe-item', boots, '').title).toContain('g - 一双+1靴子')
    expect(describeDisplay('describe-item', gloves, '').title).toContain('h - 一双敏捷的+2手套（已穿戴）')
    const row = menuLabel('<lightgrey>g - a +1 pair of boots</lightgrey>', '', 'inventory')
    expect(row).toBe('<lightgrey>g - 一双+1靴子</lightgrey>')
    expect(describeDisplay('describe-item', unidentified, '').title).toMatch(/^i - 一双绣花的靴子[.]?$/)
    const artefactTitle = describeDisplay('describe-item', artefact, '').title
    expect(artefactTitle).toContain('被诅咒的一双+0手套「the Revealing Sun」（已穿戴）')
    expect(artefactTitle).toMatch(/\{[^{}]+\}$/)
    await setLang('en')
    expect(describeDisplay('describe-item', boots, '').title).toBe(boots)
  })

  it('localizes a quiver menu without changing keys, counts or colour markup', async () => {
    await setLang('zh')
    expect(menuTitle('Quiver which action? ([<w>-</w>] to clear)', 'actions')).toBe('要预备哪个动作？ ([<w>-</w>] 清除)')
    expect(menuLabel('<lightcyan>Items</lightcyan> <lightgrey>([<w>,</w>] to cycle)</lightgrey>', '', 'actions')).toBe('<lightcyan>物品</lightcyan> <lightgrey>([<w>,</w>] 切换分组)</lightgrey>')
    expect(menuLabel('a - Zap: <yellow>wand of flame (15)</yellow>', '', 'actions')).toBe('a - 发动： <yellow>火焰魔杖 (15)</yellow>')
    expect(menuLabel('b - Cast: <darkgrey>Shock</darkgrey>', '', 'actions')).not.toMatch(/Cast|Shock/)
    expect(tMore('[<w>*/%</w>] inventory  [<w>&</w>] all spells  [<w>!</w>] focus mode: <w>off</w>|on', 'actions')).toBe('[<w>*/%</w>] 背包  [<w>&</w>] 全部法术  [<w>!</w>] 专注模式: <w>关</w>|开')
  })

  it('localizes the complete shop confirmation with the original costs and keys', async () => {
    const text = 'Purchase items for 72 gold?  (y/N)\nYou have 102 gold pieces. After the purchase, you will have 30 gold pieces.\n[Esc] exit     [!] buy|examine items     [a-g] mark item for purchase\n[/] sort (type)     [Enter] buy marked items     [A-G] put item on shopping list'
    await setLang('zh')
    expect(promptText(text)).toBe('花费 72 金币购买所选物品吗？  (y/N)\n你现有 102 枚金币。 购买后还剩 30 枚金币。\n[Esc] 退出　[!] 购买|查看物品　[a-g] 标记购买\n[/] 排序（类型）　[Enter] 购买已标记物品　[A-G] 加入购物清单')
    await setLang('en')
    expect(promptText(text)).toBe(text)
  })

  it('shows eel prose and an aligned damage table with the engine values', async () => {
    await setLang('zh')
    const table = '        Skill     HP     Jolt damage\n-------------------------------------\nMin     12        +0%    1d25\nMax     20        +0%    1d44\nCur     <red>0.0</red>       -90%   1d1'
    const detail = 'A strange sea fossil.\n\n' + table + '\n\nYour skill:   0.0; use <white>(s)</white> to set 12.0 as a target for Shapeshifting.'
    const shown = describeDisplay('describe-item', 'c - eel talisman', detail).body
    expect(shown).toContain('电弧')
    expect(shown).not.toMatch(/\{\{|hand_names|Jolt damage|Your skill/)
    expect(shown).toMatch(/\(s\).*12\.0/)
    expect(consoleHtml(shown)).toMatch(/<th>电击伤害<\/th>[\s\S]*<td>1d25<\/td>[\s\S]*<td><span class="fg\d+">0\.0<\/span><\/td>/)
    const ring = 'A ring that improves the wearer’s ability to avoid attacks.\n\n<yellow>It affects your evasion (+5).</yellow>'
    expect(describeDisplay('describe-item', 'g - a +5 ring of evasion', ring).body).toContain('<yellow>闪避修正（+5）。</yellow>')
  })
  it('translates post-identification inventory messages without changing slot letters or colours', async () => {
    const old = 'o -> <magenta>L - a potion of lignification</magenta>'
    const haste = 'n -> <yellow>h - a potion of haste</yellow>'
    await setLang('zh')
    expect(gameMessageText(old, 0)).toBe('o -> <magenta>L - 木化药水</magenta>')
    expect(gameMessageText(haste, 0)).toBe('n -> <yellow>h - 加速药水</yellow>')
    expect(gameMessageText(old, 32)).toBe(old)
    await setLang('en')
    expect(gameMessageText(old, 0)).toBe(old)
  })
  it('keeps shop metadata, unidentified labels, and the literal spell search intact', async () => {
    const stock = '<red>b $ </red><lightgrey>[Orc:2]  23 gold  a scroll labelled IBITAO DEOCH (unknown) (owned: 2)</lightgrey>'
    const footer = 'Matches: <w>read|buy</w>\n[<w>Ctrl-F</w>] search'
    const purchase = 'Purchase items in shopping list for 23 gold? This will use your shop voucher. (y/N)'
    await setLang('zh')
    expect(menuLabel(stock, '', 'shop')).toMatch(/^<red>b \$ <\/red><lightgrey>\[[^\]]+:2\]  23 金币 {2}.*IBITAO DEOCH.*（未鉴定）.*（已有 2 件）<\/lightgrey>$/)
    expect(tMore(footer)).toBe('匹配：<w>read|buy</w>\n[<w>Ctrl-F</w>] 搜索')
    expect(promptText(purchase)).toBe('花费 23 金币购买购物清单中的物品吗？这将使用购物券。 (y/N)')
    await setLang('en')
    expect(menuLabel(stock, '', 'shop')).toBe(stock)
    expect(tMore(footer)).toBe(footer)
    expect(promptText(purchase)).toBe(purchase)
  })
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

  it('shows the same translations in history, without changing row count, prefix or colour', async () => {
    const raw = '<darkgrey>_<red>You feel a surge of power!<lightgrey>\n <cyan>Press: ? - help, Dir - move target<lightgrey>'
    await setLang('zh')
    const [first, second] = translateMessageHistory(raw).split('\n')
    expect(first).toMatch(/^<darkgrey>_<red>\p{Script=Han}+.*<lightgrey>$/u)
    expect(second).toBe(' <cyan>按键：? - 帮助，方向键 - 移动准星<lightgrey>')
    await setLang('en')
    expect(translateMessageHistory(raw)).toBe(raw)
  })

  it('keeps the highlighted health and original hit chance in targeting copy', async () => {
    const raw = '<cyan>Aim: <lightgrey>an iron dragon (<yellow>moderately wounded<lightgrey>, 91% to hit)<lightgrey>'
    await setLang('zh')
    const shown = gameMessageText(raw, 2)
    expect(shown).toMatch(/^<cyan>瞄准： <lightgrey>[^<]+（<yellow>[^<]+<lightgrey>，命中率 91%）<lightgrey>$/u)
    expect(shown).not.toContain('wounded')
    const equipped = '<cyan>Aim: <lightgrey>an orc wizard, wielding a +0 dagger (silenced, <yellow>almost dead<lightgrey>, 100% to hit)<lightgrey>'
    const equippedShown = gameMessageText(equipped, 2)
    expect(equippedShown).toMatch(/手持.*（沉默，<yellow>濒死<lightgrey>，命中率 100%）/u)
    expect(equippedShown.replace(/<[^>]+>/g, '')).not.toMatch(/[A-Za-z]/)
  })

  it('translates projectile events while retaining the target name and colour runs', async () => {
    const raw = '<lightgrey>You shoot a slug.<lightgrey> <darkgrey>The slug completely misses Tatacsir.<lightgrey>'
    await setLang('zh')
    expect(gameMessageText(raw, 0)).toBe('<lightgrey>你射出一枚弹丸。<lightgrey> <darkgrey>弹丸完全没能击中Tatacsir。<lightgrey>')
    expect(gameMessageText('The slug hits the elephant but does no damage.', 0)).toBe('弹丸击中了大象，但没有造成伤害。')
    await setLang('en')
    expect(gameMessageText(raw, 0)).toBe(raw)
  })

  it('renders a generated scroll label without identifying it or changing its colour', async () => {
    const raw = '<lightgrey>Found <lightblue>a scroll labelled IBITAO DEOCH<lightgrey>.'
    await setLang('zh')
    expect(gameMessageText(raw, 21)).toBe('<lightgrey>发现了<lightblue>标签为「IBITAO DEOCH」的卷轴<lightgrey>。')
    await setLang('en')
    expect(gameMessageText(raw, 21)).toBe(raw)
  })

  it('preserves the highlighted keys in the altar conversion hint', async () => {
    const hint = '<lightgrey>(press <white>Y<lightgrey> on the <white>a<lightgrey>bility menu to convert to Beogh)'
    await setLang('zh')
    expect(gameMessageText(hint, 0)).toBe('<lightgrey>（按 <white>Y<lightgrey> 改信贝奥格，需先打开能力菜单（<white>a<lightgrey>））')
    await setLang('en')
    expect(gameMessageText(hint, 0)).toBe(hint)
  })

  it('translates the single-action aiming legend without changing its colour tags', async () => {
    const raw = 'Press: <white>?</white> - help, <white>Q</white> - select action\n<cyan>Shift-Dir - straight line</cyan>'
    await setLang('zh')
    expect(gameMessageText(raw, 0)).toBe('按键：<white>?</white> - 帮助，<white>Q</white> - 选择动作\n<cyan>Shift + 方向键 - 直线瞄准</cyan>')
    const remapped = 'Press: ? - help, <white>F2</white> - select action, <white>[</white> or <white>]</white> - cycle\nDir - look around, f - activate'
    expect(gameMessageText(remapped, 0)).toBe('按键：? - 帮助，<white>F2</white> - 选择动作，<white>[</white> 或 <white>]</white> - 切换\n方向键 - 环顾，f - 激活')
    await setLang('en')
    expect(gameMessageText(raw, 0)).toBe(raw)
  })

  it('preserves a new character name, colours and menu shortcuts in both languages', async () => {
    const title = '<brown>Welcome, Wayfarer the Human.</brown><yellow> Please select your background.</yellow>'
    const choice = '<white>+</white> - <lightgrey>Recommended background</lightgrey>'
    await setLang('zh')
    expect(newgameTitle(title)).toBe('<brown>欢迎，Wayfarer（人类）。</brown><yellow> 请选择你的职业。</yellow>')
    expect(choiceLabel(choice)).toBe('<white>+</white> - <lightgrey>推荐职业</lightgrey>')
    await setLang('en')
    expect(newgameTitle(title)).toBe(title)
    expect(choiceLabel(choice)).toBe(choice)
  })

  it('retains floor counts and waypoint destinations in exploration messages', async () => {
    const fall = 'You fall into a shaft and drop 1 floor!'
    const sucked = 'You are sucked into a shaft and drop 3 floors!'
    const waypoint = 'Waypoint 2 re-assigned from Dungeon:2 to Dungeon:3.'
    await setLang('zh')
    expect(gameMessageText(fall, 0)).toBe('你掉进竖井，坠落了 1 层！')
    expect(gameMessageText(sucked, 0)).toBe('你被吸进竖井，坠落了 3 层！')
    expect(gameMessageText(waypoint, 0)).toBe('航点 2 已从地牢:2移至地牢:3。')
    expect(gameMessageText('Welcome back to the Dungeon!', 0)).toBe('欢迎回到地牢！')
    expect(gameMessageText('Found two stairs.', 0)).toBe('发现了2 段楼梯。')
    expect(gameMessageText('<lightgrey>Found <white>two stairs<lightgrey>.', 0)).toBe('<lightgrey>发现了<white>2 段楼梯<lightgrey>。')
    const options = '<lightgrey>Options read from "/rc/init.txt".</lightgrey>'
    expect(gameMessageText(options, 0)).toBe('<lightgrey>已从「/rc/init.txt」读取设置。</lightgrey>')
    expect(gameMessageText(options, 32)).toBe(options)
    await setLang('en')
    expect(gameMessageText(waypoint, 0)).toBe(waypoint)
  })

  it('retains portal depth and raw confirmation keys across languages', async () => {
    const raw = 'If you enter this portal you could be pulled as deep as Abyss:3 and might not be able to return immediately. Continue? (y/N)'
    await setLang('zh')
    expect(promptText(raw)).toBe('进入这扇传送门后，你可能被拉到深渊第 3 层，也可能无法立即返回。继续吗？ (y/N)')
    await setLang('en')
    expect(promptText(raw)).toBe(raw)
  })

  it('retains spell levels and the library warning in spell confirmations', async () => {
    const learn = 'Memorise Blink, consuming 2 spell levels and leaving 1? (y/N)'
    const forget = 'Forget Blink, freeing 2 spell levels for a total of 3? This spell is not in your library! (y/N)'
    await setLang('zh')
    expect(promptText(learn)).toMatch(/^要记忆\p{Script=Han}+吗？将消耗 2 个法术等级，剩余 1 个。 \(y\/N\)$/u)
    expect(promptText(forget)).toMatch(/^要遗忘\p{Script=Han}+吗？将腾出 2 个法术等级，届时共有 3 个。你的法术库里没有这个法术！ \(y\/N\)$/u)
    await setLang('en')
    expect(promptText(learn)).toBe(learn)
    expect(promptText(forget)).toBe(forget)
  })

  it.each([
    ['Vampire', 'Human', '吸血鬼', '人类'],
    ['Lava Orc', 'Mountain Dwarf', '熔岩兽人', '山矮人'],
    ['Armataur', 'Gale Centaur', '甲尾人', '疾风半人马'],
  ])('preserves the confirmation keys when converting a %s save to %s', async (from, to, fromZh, toZh) => {
    const raw = `This ${from} save game cannot be loaded as-is. If you load it now,\nyour character will be converted to a ${to}. Continue? (y/N)`
    await setLang('zh')
    expect(promptText(raw)).toBe(`这份${fromZh}存档无法直接加载。现在加载会将你的角色转换为${toZh}。继续吗？ (y/N)`)
    await setLang('en')
    expect(promptText(raw)).toBe(raw)
  })

  it('translates gameplay terms but leaves player-chosen names unchanged', async () => {
    const ghost = "The slug hits Wayfarer's ghost but does no damage."
    const namedHit = 'Tatacsir hits you but does no damage!!'
    await setLang('zh')
    expect(gameMessageText(ghost, 0)).toBe('弹丸击中了Wayfarer的幽魂，但没有造成伤害。')
    expect(gameMessageText(namedHit, 0)).toMatch(/^Tatacsir[^A-Za-z]*你，但没有造成伤害！！$/u)
    expect(gameMessageText('Throw: 17 darts (poison)', 2)).toBe('投掷：淬毒飞镖 ×17')
    expect(gameMessageText('A staircase back to the Lair.', 2)).toBe('回到兽巢的楼梯。')
    await setLang('en')
    expect(gameMessageText(ghost, 0)).toBe(ghost)
    expect(gameMessageText(namedHit, 0)).toBe(namedHit)
  })

  it('preserves both skill shortcuts and display-cell positions and leaves prompt keys visible', async () => {
    const raw = '  <span class="fg8">a - Fighting         0.0   </span><span class="fg15">-2    </span><span class="fg7">f + Spellcasting     3.4</span>'
    const keys = scrapeCrt('skills', [raw])
    await setLang('zh')
    const display = skillLine(raw, keys)
    const text = crtPlainText(display)
    expect(text).toMatch(/a - \p{Script=Han}+.*f \+ \p{Script=Han}+/u)
    expect(rowLength([{ text: text.slice(0, text.indexOf('f +')) }])).toBe(keys[1].col)
    const maces = '<span class="fg8">b - Maces &amp; Flails  0.0</span>'
    expect(skillLine(maces, scrapeCrt('skills', [maces]))).toMatch(/^<span class="fg8">b - 锤与链枷 +0\.0<\/span>$/)
    const cast = '<lightgrey>Select a spell to cast</lightgrey>   [<w>?</w>] help'
    expect(tMore(cast)).toBe('<lightgrey>选择要施放的法术</lightgrey>   [<w>?</w>] 帮助')
    const help = 'Skills enhanced by Heroism and cross-training are in <span class="fg2">green</span>. Skills reduced by jademantle form are in <span class="fg5">magenta</span>.'
    expect(crtPlainText(skillLine(help, []))).toBe('受英雄气概、交叉训练增强的技能以绿色显示。受翡翠披甲形态削弱的技能以品红色显示。')
    expect(promptText('Really attack? (y/N)')).toBe('确定要攻击吗？ (y/N)')
    expect(promptText('Really target yourself? (y/N)')).toBe('确定要以自己为目标吗？ (y/N)')
    expect(promptText('Press: ? - help, v - describe, . - travel, g - get item')).toBe('按键：? - 帮助，v - 描述，. - 前往，g - 拾取物品')
  })
})
