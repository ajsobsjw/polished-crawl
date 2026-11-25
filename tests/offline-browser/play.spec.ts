import { createServer, request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { expect, test as base, type Page } from '@playwright/test'
import { MouseMode } from '../../packages/webtiles/src/protocol'

// Cut the origin at the socket. This also blocks worker requests in browsers whose
// automation offline switch bypasses service workers on the first navigation.
const test = base.extend<{ origin: { url: string; disconnect(): void } }>({
  origin: async ({ baseURL }, use) => {
    const deployed = process.env.OFFLINE_TEST_PUBLIC_URL
    if (deployed) {
      await use({ url: new URL(deployed).origin, disconnect() {} })
      return
    }
    let connected = true
    const server = createServer((req, res) => {
      if (!connected) { req.socket.destroy(); return }
      const upstream = request(new URL(req.url!, baseURL), { headers: req.headers }, reply => {
        res.writeHead(reply.statusCode!, reply.headers)
        reply.pipe(res)
      })
      upstream.on('error', () => res.destroy())
      req.pipe(upstream)
    })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    try {
      await use({ url: 'http://127.0.0.1:' + (server.address() as AddressInfo).port,
        disconnect() { connected = false; server.closeAllConnections() } })
    } finally {
      server.closeAllConnections()
      await new Promise<void>(resolve => server.close(() => resolve()))
    }
  },
})

// Read the real worker's public WebTiles output to compare the engine state across two independent boots.
interface Player { turn?: number; name?: string; pos?: { x: number; y: number } }
declare global { interface Window { observedPlayer: Player; receivedMap: boolean; terrain: Record<string, number>; inputMode: number } }

async function finishCreation(page: Page) {
  await expect(page.locator('.popup.type-newgame-choice').first()).toBeVisible({ timeout: 20000 })
  await expect(async () => {
    if (await page.locator('.popup.type-newgame-choice').first().isVisible()) await page.keyboard.press('a')
    expect(await page.evaluate(() => window.receivedMap)).toBe(true)
  }).toPass({ timeout: 20000 })
}

// Crawl rebases WebTiles coordinates when a process starts. Compare the surveyed
// terrain relative to the character to locate it across that change of origin.
function positionSnapshot(page: Page) {
  return page.evaluate(() => {
    const { name, turn, pos } = window.observedPlayer
    const area: (number | null)[] = []
    if (pos) {
      for (let y = -3; y <= 3; y++) {
        for (let x = -3; x <= 3; x++) area.push(window.terrain[[pos.x + x, pos.y + y].join(',')] ?? null)
      }
    }
    return { name, turn, area }
  })
}

test('install, save, close every page, resume and start another profile offline', async ({ context, page, origin }, testInfo) => {
  const zh = process.env.OFFLINE_TEST_ZH === '1'
  const playOffline = zh ? '离线游玩' : 'Play Offline'
  await context.routeWebSocket(/^wss:/, ws => ws.send(JSON.stringify({ msg: 'lobby_complete' })))
  await context.route(/^https:\/\//, route => new URL(route.request().url()).origin === origin.url ? route.continue() : route.abort())
  await context.addInitScript(lang => {
    if (!localStorage.getItem('polished-crawl:language')) localStorage.setItem('polished-crawl:language', lang)
  }, zh ? 'zh' : 'en')
  await context.addInitScript(() => {
    window.observedPlayer = {}
    window.receivedMap = false
    window.Worker = class extends Worker {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options)
        if (!String(url).includes('/offline-worker/')) return
        window.observedPlayer = {}
        window.receivedMap = false
        window.terrain = {}
        this.addEventListener('message', ({ data }) => {
          if (data.type !== 'output') return
          for (const line of data.text.trim().split('\n')) {
            if (!line.startsWith('{')) continue
            const msg = JSON.parse(line)
            if (msg.msg === 'map' && msg.cells?.length) {
              window.receivedMap = true
              if (msg.clear) window.terrain = {}
              let x = 0, y = 0
              for (const cell of msg.cells) {
                x = cell.x ?? x + 1
                y = cell.y ?? y
                if (typeof cell.f === 'number') window.terrain[[x, y].join(',')] = cell.f
              }
            }
            if (msg.msg === 'player') Object.assign(window.observedPlayer, msg)
            if (msg.msg === 'input_mode') window.inputMode = msg.mode
          }
        })
      }
    }
  })
  const engineRequests: string[] = []
  context.on('request', req => { if (req.url().includes('/engine/')) engineRequests.push(req.url()) })
  await page.goto(origin.url)
  await expect(page.getByRole('button', { name: playOffline })).toBeVisible()
  if (testInfo.project.name === 'chromium') {
    const language = page.locator('[data-focus="language"]')
    await language.click()
    await expect(page.getByRole('button', { name: zh ? 'Play Offline' : '离线游玩' })).toBeVisible()
    await expect(language).toHaveText(zh ? '简体中文' : 'English')
    await language.click()
    await expect(page.getByRole('button', { name: playOffline })).toBeVisible()
  }
  expect(engineRequests).toEqual([])
  await page.getByRole('button', { name: playOffline }).click()
  // Fixed generation through DCSS's normal per-profile RC setting.
  await page.evaluate(() => {
    for (const profile of ['player', 'anotherplayer']) localStorage.setItem('orbrun.offline.rc:' + profile, 'game_seed = 1')
  })
  const channel = process.env.OFFLINE_TEST_CHANNEL === 'trunk' || testInfo.project.name === 'firefox' ? 'Trunk' : 'Stable'
  const ready = zh ? new RegExp(`${channel === 'Trunk' ? '开发版' : '稳定版'} · 离线已就绪`) : new RegExp(channel + ' · Ready offline')
  const install = page.locator('[data-focus="install:' + channel.toLowerCase() + '"]')
  await expect(install).toContainText('MiB', { timeout: 20000 })
  await install.click()
  await expect(page.getByText(ready)).toBeVisible({ timeout: 60000 })
  await page.screenshot({ path: testInfo.outputPath('offline-ready.png') })
  const game = page.locator('[data-focus^="play:offline-"]').first()
  await game.click()
  const human = page.locator('.popup.type-newgame-choice [data-hotkey]').filter({ hasText: zh ? /人类/ : /\bHuman\b/ })
  await expect(human).toHaveCount(1, { timeout: 20000 })
  await page.keyboard.press(String.fromCharCode(Number(await human.getAttribute('data-hotkey'))))
  const hunter = page.locator('.popup.type-newgame-choice [data-hotkey]').filter({ hasText: zh ? /猎手/ : /\bHunter\b/ })
  await expect(hunter).toHaveCount(1)
  const creation = page.locator('.popup.type-newgame-choice').filter({ has: page.locator('[data-hotkey]').filter({ hasText: zh ? /猎手/ : /\bHunter\b/ }) })
  await expect(creation).toContainText(zh ? '欢迎，Player（人类）。 请选择你的职业。' : 'Welcome, Player the Human. Please select your background.')
  await expect(creation).toContainText(zh ? '推荐职业' : 'Recommended background')
  await page.keyboard.press(String.fromCharCode(Number(await hunter.getAttribute('data-hotkey'))))
  await expect.poll(() => page.evaluate(() => window.receivedMap)).toBe(true)
  if (testInfo.project.name === 'chromium') {
    const inputMode = () => page.evaluate(() => window.inputMode)
    await expect.poll(inputMode).toBe(MouseMode.COMMAND)
    if (process.env.OFFLINE_TEST_NARROW === '1') {
      const cog = page.getByRole('button', { name: zh ? '打开系统菜单' : 'Open system menu' })
      await expect(cog).toHaveAttribute('title', zh ? '系统菜单' : 'System menu')
      await cog.tap()
      const system = page.locator('.sysmenu')
      await system.getByRole('tab', { name: zh ? '系统' : 'System' }).tap()
      await expect(system).toContainText(zh ? '保存并退出' : 'Save and exit')
      const resume = system.getByRole('button', { name: zh ? /继续游戏/ : /Resume/ })
      await resume.tap()
      await expect(system).toBeHidden()
    }
    await expect(page.locator('.stats')).toContainText(zh ? /射击：a\) (?:\+0\s*)?短弓/ : /Fire: a\) \+0 shortbow/)
    const stats = page.locator('.stats')
    const narrow = process.env.OFFLINE_TEST_NARROW === '1'
    if (narrow && zh && channel === 'Stable') {
      await expect(page.locator('.messages')).toContainText(/发现了2\s*段楼梯。/)
    }
    if (!narrow) await expect(page.locator('.messages')).toContainText(zh ? '已从「/rc/init.txt」读取设置。' : 'Options read from "/rc/init.txt".')
    await expect(stats).toContainText(zh ? narrow ? /甲:?\s*3/ : /护甲:\s*3/ : /AC:?\s*3/)
    await expect(stats).toContainText(zh ? narrow ? /力:?\s*11/ : /力量:\s*11/ : /(?:Str|St):?\s*11/)
    await expect(stats).toContainText('16/16')
    expect(await stats.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    await page.screenshot({ path: testInfo.outputPath('translated-stats.png') })
    await page.keyboard.press('i')
    const pack = page.getByRole('tablist', { name: zh ? '背包分类' : 'Inventory categories' })
    const gear = pack.getByRole('tab', { name: zh ? /^装备 \(\d+\/52\)$/ : /^Gear \(\d+\/52\)$/ })
    await expect(gear).toHaveAttribute('aria-selected', 'true')
    await expect(pack.getByRole('tab', { name: zh ? '药水' : 'Potions' })).toBeAttached()
    await expect(pack.getByRole('tab', { name: zh ? '卷轴' : 'Scrolls' })).toBeAttached()
    const packBody = page.locator('.paged-pack .body')
    await expect(packBody).toContainText(zh ? /武器\s*\(按键跳至首项：\s*\)/ : /Hand Weapons\s*\(go to first with/)
    await expect(packBody).toContainText(zh ? /护甲\s*\(按键跳至首项：\s*\[/ : /Armour\s*\(go to first with/)
    if (!narrow && zh) await expect(pack.locator('.pack-hint')).toContainText('切换分类')
    await expect.poll(() => pack.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    await page.screenshot({ path: testInfo.outputPath('translated-pack.png') })
    await packBody.getByText(zh ? /短弓/ : /shortbow/).click({ button: 'right' })
    const detail = page.locator('.popup.type-describe-item')
    await expect(detail.locator(zh ? '.localized-describe' : '.body')).toBeVisible()
    await expect(detail.locator('[data-hotkey="="]')).toContainText(zh ? '调整物品快捷键' : 'adjust')
    await expect(detail.locator('[data-hotkey="s"]')).toContainText(zh ? '设定技能目标' : 'kill target')
    expect(await detail.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    expect(await detail.locator('.body').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    expect(await detail.locator('.actions').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    await expect(detail.locator('.actions')).toBeInViewport()
    await page.keyboard.press('Escape')
    await expect(detail).toBeHidden()
    await page.keyboard.press('Escape')
    await expect(pack).toBeHidden()
    await expect.poll(inputMode).toBe(MouseMode.COMMAND)
    await page.keyboard.press('Q')
    const quiver = page.locator('.menu_actions')
    await expect(quiver.locator('.title')).toContainText(zh ? '要预备哪个动作？' : 'Quiver which action?')
    await expect(quiver.locator('.more')).toContainText(zh ? '专注模式' : 'focus mode')
    await page.screenshot({ path: testInfo.outputPath('quiver-menu.png') })
    await page.keyboard.press('Escape')
    await expect(quiver).toBeHidden()
    await expect.poll(inputMode).toBe(MouseMode.COMMAND)
    const fireHelp = page.getByText(zh ? /直线瞄准|移动准星/ : /straight line|move target/).first()
    const startingTurn = await page.evaluate(() => window.observedPlayer.turn ?? 0)
    await page.keyboard.press('<')
    const leaveDungeon = page.locator('.prompt-card').filter({ hasText: zh ? /确定要离开地牢吗/ : /Are you sure you want to leave the Dungeon/i })
    await expect(leaveDungeon).toBeVisible()
    if (process.env.OFFLINE_TEST_NARROW === '1') {
      await leaveDungeon.locator('.chip').filter({ has: page.locator('.label', { hasText: zh ? /^否$/ : /^No$/ }) }).tap()
    } else {
      await page.keyboard.press('Enter')
    }
    await expect(leaveDungeon).toBeHidden()
    await expect.poll(inputMode).toBe(MouseMode.COMMAND)
    expect(await page.evaluate(() => window.observedPlayer.turn ?? 0)).toBe(startingTurn)
    await page.keyboard.press('f')
    await expect.poll(inputMode).toBe(MouseMode.TARGET_PATH)
    await expect(fireHelp).toBeVisible()
    await page.keyboard.press('Escape')
    await expect.poll(inputMode).toBe(MouseMode.COMMAND)
    expect(await page.evaluate(() => window.observedPlayer.turn ?? 0)).toBe(startingTurn)
    await page.keyboard.press('f')
    await expect.poll(inputMode).toBe(MouseMode.TARGET_PATH)
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('.')
    await expect.poll(() => page.evaluate(() => window.observedPlayer.turn ?? 0)).toBeGreaterThan(startingTurn)
    await expect.poll(inputMode).toBe(MouseMode.COMMAND)
    await page.keyboard.press('F1')
    await expect(page.locator('.menu_game_menu')).toBeVisible()
    await page.keyboard.press('~')
    const macros = page.locator('.menu_macros')
    await expect(macros).toBeVisible()
    await page.keyboard.press('~')
    const mapping = page.locator('.menu_macro_mapping')
    await expect(mapping).toContainText(zh ? '输入触发键' : 'Input trigger key')
    await page.keyboard.press('Space')
    const macroAction = mapping.locator('input.text')
    await expect(macroAction).toBeVisible()
    await macroAction.fill('.')
    await macroAction.press('Enter')
    await expect(mapping).toBeHidden()
    await page.keyboard.press('Escape')
    await expect(macros).toBeHidden()
    await page.keyboard.press('Escape')
    await expect(page.locator('.menu_game_menu')).toBeHidden()
    await expect.poll(inputMode).toBe(MouseMode.COMMAND)
    const beforeMacro = await page.evaluate(() => window.observedPlayer.turn ?? 0)
    await page.keyboard.press('Space')
    await expect.poll(() => page.evaluate(() => window.observedPlayer.turn ?? 0)).toBeGreaterThan(beforeMacro)
  }
  await page.keyboard.press('m')
  const skills = page.locator('.crt-line').filter({ hasText: zh ? /格斗/ : /Fighting/ }).first()
  await expect(skills).toBeVisible()
  await page.keyboard.press('=')
  await expect(page.locator('.crt-line').filter({ hasText: zh ? /清除选中目标/ : /clear selected target/ })).toBeVisible()
  await page.keyboard.press('a')
  const skillTarget = page.locator('.popup .header .what').filter({ hasText: zh ? /技能目标/ : /skill target/i })
  await expect(skillTarget).toBeVisible()
  const targetInput = page.locator('.popup').filter({ has: page.locator('.header .what').filter({ hasText: zh ? /技能目标/ : /skill target/i }) }).locator('input.text')
  await targetInput.fill('8')
  await targetInput.press('Enter')
  await expect(skillTarget).toBeHidden()
  await expect(skills).toBeVisible()
  await expect(skills).toContainText(/\b8\.0\b/)
  if (zh) {
    const crt = page.locator('.menu_skills .crt')
    await page.keyboard.press('*')
    const maces = crt.locator('.crt-line').filter({ hasText: '锤与链枷' })
    await expect(maces).toBeVisible()
    await expect(crt).toContainText('资质')
    expect(await crt.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    const levelX = (row: typeof skills) => row.evaluate(el => {
      const nodes = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
        const level = /\d+\.\d/.exec(node.textContent ?? '')
        if (!level) continue
        const range = document.createRange()
        range.setStart(node, level.index)
        range.setEnd(node, level.index + level[0].length)
        return range.getBoundingClientRect().left
      }
      throw new Error('Skill level missing')
    })
    expect(Math.abs(await levelX(skills) - await levelX(maces))).toBeLessThan(1)
    await page.screenshot({ path: testInfo.outputPath('localized-skill-targets.png') })
  }
  // Esc can leave target-selection mode before closing the skill menu.
  await page.keyboard.press('Escape')
  if (await skills.isVisible()) await page.keyboard.press('Escape')
  await expect(skills).toBeHidden()
  await page.keyboard.press('Control+p')
  const history = page.locator('.type-formatted-scroller')
  await expect(history).toBeVisible()
  if (zh) await expect(history).toContainText('消息历史')
  await expect(history).toContainText(zh ? '游戏种子：1（自定义种子）' : 'Game seed: 1 (custom seed)')
  await expect(history).toContainText(zh ? '查看指令列表及其他信息。' : 'for a list of commands and other information.')
  if (testInfo.project.name === 'chromium') await expect(history).toContainText(zh ? /你射出/ : /You shoot/)
  if (process.env.OFFLINE_TEST_NARROW === '1') {
    // Constrain the history viewport so the short seeded session still overflows.
    const body = history.locator('.body')
    await page.addStyleTag({ content: '.type-formatted-scroller > .body { max-height: 32px }' })
    await expect.poll(() => body.evaluate(el => el.scrollHeight - el.clientHeight)).toBeGreaterThan(1)
    const distanceFromEnd = () => body.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop)
    await page.keyboard.press('End')
    await expect.poll(distanceFromEnd).toBeLessThanOrEqual(1)
    await expect.poll(() => body.evaluate(el => el.scrollTop)).toBeGreaterThan(0)
    await page.keyboard.press('Home')
    await expect.poll(() => body.evaluate(el => el.scrollTop)).toBe(0)
    await page.keyboard.press('PageDown')
    await expect.poll(() => body.evaluate(el => el.scrollTop)).toBeGreaterThan(0)
  }
  await page.keyboard.press('Escape')
  await expect(history).toBeHidden()
  await page.keyboard.press('x')
  await expect(page.getByText(zh ? /帮助.*描述/ : /help.*describe/).first()).toBeVisible()
  await page.keyboard.press('Escape')
  if (testInfo.project.name === 'chromium') {
    const competing = await context.newPage()
    await competing.goto(page.url())
    await expect(competing.getByText('This character is already open in another tab.')).toBeVisible()
    await competing.close()
  }
  const initial = await page.evaluate(() => window.observedPlayer.pos!)
  // Try adjacent cells until Crawl confirms movement through a walkable one.
  let moved = false
  for (const key of ['h', 'j', 'k', 'l', 'y', 'u', 'b', 'n']) {
    await page.keyboard.press(key)
    moved = await page.waitForFunction(start => {
      const pos = window.observedPlayer.pos
      return !!pos && (pos.x !== start.x || pos.y !== start.y)
    }, initial, { timeout: 750 }).then(() => true, () => false)
    if (moved) break
  }
  expect(moved).toBe(true)
  const saved = await positionSnapshot(page)
  expect(saved.turn).toBeGreaterThan(0)
  expect(new Set(saved.area).size).toBeGreaterThan(1)
  await page.keyboard.press('Shift+S')
  await expect(page.locator('.prompt-card')).toContainText(zh ? '保存游戏并退出吗？' : 'Save game and exit?')
  await page.keyboard.press('y')
  await expect(page.locator('.polished-home')).toBeVisible({ timeout: 15000 })
  await page.close()
  origin.disconnect()
  if (process.env.OFFLINE_TEST_PUBLIC_URL) await context.setOffline(true)
  const reopened = await context.newPage()
  await reopened.goto(origin.url)
  await reopened.getByRole('button', { name: playOffline }).click()
  await expect(reopened.getByText(ready)).toBeVisible()
  await reopened.locator('[data-focus^="play:offline-"]').first().click()
  await expect.poll(() => positionSnapshot(reopened)).toEqual(saved)
  await reopened.keyboard.press('.')
  await expect.poll(() => reopened.evaluate(() => window.observedPlayer.turn!)).toBeGreaterThan(saved.turn!)
  const dungeon = await reopened.locator('canvas.view').elementHandle()
  await reopened.keyboard.press('Shift+X')
  await expect.poll(() => dungeon!.evaluate(canvas => canvas.isConnected)).toBe(false)
  await reopened.keyboard.press('Escape')
  await reopened.keyboard.press('Shift+S')
  await reopened.keyboard.press('y')
  await expect(reopened.locator('.polished-home')).toBeVisible()
  await reopened.locator('[data-focus="account"]').click()
  await reopened.getByRole('button', { name: zh ? /添加本地档案/ : /Add an offline account/ }).click()
  await reopened.locator('input').filter({ visible: true }).first().fill('AnotherPlayer')
  await reopened.locator('input').filter({ visible: true }).first().press('Enter')
  await reopened.locator('[data-focus^="play:offline-"]').first().click()
  if (testInfo.project.name === 'chromium') {
    const select = async (name: RegExp) => {
      const choice = reopened.locator('.popup.type-newgame-choice [data-hotkey]').filter({ hasText: name })
      await expect(choice).toHaveCount(1, { timeout: 20000 })
      await reopened.keyboard.press(String.fromCharCode(Number(await choice.getAttribute('data-hotkey'))))
    }
    await select(zh ? /人类/ : /\bHuman\b/)
    await select(zh ? /咒法师/ : /\bConjurer\b/)
    await expect.poll(() => reopened.evaluate(() => window.receivedMap)).toBe(true)
    const mode = () => reopened.evaluate(() => window.inputMode)
    const turn = () => reopened.evaluate(() => window.observedPlayer.turn ?? 0)
    await expect.poll(mode).toBe(MouseMode.COMMAND)
    const initialTurn = await turn()
    await expect(reopened.locator('.stats')).toContainText(zh ? '魔法飞弹' : 'Magic Dart')
    await reopened.keyboard.press('I')
    const spells = reopened.locator('.popup.menu').filter({ hasText: zh ? /法术/ : /spells/i }).last()
    await expect(spells.locator('.more')).toContainText(zh ? '选择法术查看描述' : 'Select a spell to describe')
    await reopened.keyboard.press('a')
    const spellDetail = reopened.locator('.popup.type-describe-spell')
    await expect(spellDetail).toContainText(zh ? /目前看不到任何会受此法术影响的敌对目标/ : /This spell would have no effect right now/)
    await expect(spellDetail.locator(zh ? '.localized-describe' : '.body')).toContainText(zh ? /等级[：:]\s*1.*学派/s : /Level:\s*1.*School/s)
    await expect(spellDetail).toContainText(zh ? '伤害：' : 'Damage:')
    await reopened.keyboard.press('Escape')
    await expect(spellDetail).toBeHidden()
    await reopened.keyboard.press('Escape')
    await expect.poll(mode).toBe(MouseMode.COMMAND)
    await reopened.keyboard.press('z')
    await reopened.keyboard.press('a')
    await expect(reopened.getByText(zh ? /射程内看不到可受影响的怪物/ : /can't see any susceptible monsters within range/).first()).toBeVisible()
    await reopened.keyboard.press('Z')
    await reopened.keyboard.press('*')
    const actionTabs = reopened.getByRole('tablist', { name: zh ? '动作分类' : 'Actions' })
    await expect(actionTabs.getByRole('tab')).toHaveCount(4)
    for (const label of zh ? ['法术', '能力', '可发动道具', '预备动作'] : ['Spells', 'Abilities', 'Evocables', 'Quiver']) {
      await expect(actionTabs.getByRole('tab', { name: label, exact: true })).toBeVisible()
    }
    await expect(reopened.locator('.popup.menu .more').last()).toContainText(zh ? '选择要施放的法术' : 'Select a spell to cast')
    await expect.poll(() => actionTabs.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    await reopened.screenshot({ path: testInfo.outputPath('localized-spell-tabs.png') })
    await reopened.keyboard.press('a')
    await expect.poll(mode).toBe(MouseMode.TARGET_PATH)
    await expect(reopened.getByText(zh ? /直线瞄准|移动准星/ : /straight line|move target/).first()).toBeVisible()
    await reopened.keyboard.press('Escape')
    await expect.poll(mode).toBe(MouseMode.COMMAND)
    expect(await turn()).toBe(initialTurn)
    await reopened.keyboard.press('Z')
    await reopened.keyboard.press('a')
    await expect.poll(mode).toBe(MouseMode.TARGET_PATH)
    await reopened.keyboard.press('ArrowRight')
    await reopened.keyboard.press('.')
    await expect.poll(turn).toBeGreaterThan(initialTurn)
  } else {
    await finishCreation(reopened)
  }
  await expect.poll(() => reopened.evaluate(() => window.observedPlayer.name)).toBe('AnotherPlayer')
  await reopened.keyboard.press('.')
  await expect.poll(() => reopened.evaluate(() => window.observedPlayer.turn)).toBeGreaterThan(0)
  const wasm = engineRequests.find(url => url.endsWith('/crawl.wasm'))
  expect(wasm).toBeDefined()
  if (testInfo.project.name === 'firefox-asyncify') expect(wasm).toContain('/asyncify/')
  await testInfo.attach('runtime', { body: wasm!.includes('/asyncify/') ? 'Asyncify' : 'JSPI' })
})
