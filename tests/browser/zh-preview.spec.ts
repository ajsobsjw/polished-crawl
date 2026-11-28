import { expect } from '@playwright/test'
import { cm, MenuFlag, MouseMode } from '../../packages/webtiles/src/protocol'
import { smoke, test } from './fixtures'
import skills from '../../apps/orbrun/test/fixtures/skills-crt.json' with { type: 'json' }

for (const touch of [false, true]) {
  test.describe(touch ? 'Chinese portrait' : 'Chinese desktop', () => {
    test.use({ appLanguage: 'zh', ...(touch ? { viewport: { width: 390, height: 735 }, isMobile: true, hasTouch: true } : {}) })

    test('opens settings from the translated home menu', smoke, async ({ page }) => {
      await page.goto('/')
      const closeNews = page.getByRole('button', { name: '关闭更新内容' })
      const home = page.getByRole('navigation', { name: '主菜单' })
      await expect(home.or(closeNews)).toBeVisible()
      if (await closeNews.isVisible()) await closeNews.click()
      await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
      await expect(page.getByRole('textbox', { name: '用户名' })).toBeVisible()
      await expect(home.getByRole('button', { name: '离线游玩' })).toBeVisible()
      await expect(home.getByRole('button', { name: /开始游戏/ })).toBeVisible()
      await page.screenshot({ path: test.info().outputPath('home.png') })
      await home.getByRole('button', { name: '设置' }).click()
      await expect(page.getByRole('heading', { name: '设置' })).toBeVisible()
      await expect(page.getByRole('navigation', { name: '设置' }).getByText('界面', { exact: true })).toBeVisible()
    })

    test('localizes the skill cost screen while preserving skill and switch keys', smoke, async ({ page }) => {
      await page.goto('/testbed/map-lifecycle.html' + (touch ? '?preview-touch' : ''))
      await page.waitForFunction(() => !!window.__orbrunMapLifecycle)
      await page.evaluate(([menu, text]) => {
        window.__orbrunMapLifecycle.receive(menu)
        window.__orbrunMapLifecycle.receive(text)
      }, [skills[0], skills[1]])
      const panel = page.locator('.menu_skills .crt')
      await expect(panel).toContainText(/技能\s+等级\s+消耗\s+资质/)
      await expect(panel).toContainText(/a - 格斗/)
      await expect(panel).toContainText('提高各项技能的相对消耗以青色显示。')
      await expect(panel).toContainText('设定技能目标')
      await expect(panel).not.toContainText(/\b(?:Fighting|Spellcasting|Help|manual|training|targets)\b/)
      await expect(panel.locator('.fg3').filter({ hasText: '4.2' })).toHaveCSS('color', 'rgb(6, 152, 154)')
      if (touch) {
        await expect(page.getByRole('button', { name: '目标模式', exact: true })).toBeVisible()
        await expect(page.getByRole('button', { name: '切换视图', exact: true })).toBeVisible()
        const visibility = page.locator('.tb').filter({ hasText: /实用|有用/ })
        await expect(visibility.locator('.label')).toHaveText(/(?:实用|有用)\|全部/)
        await expect(visibility.locator('wbr')).toHaveCount(1)
        await expect(page.getByText(/投掷[:：]\s*投网×3/)).toBeVisible()
      }
      await page.screenshot({ path: test.info().outputPath('skill-cost.png') })
      for (const [label, key] of [['格斗', 'a'], ['训练|消耗|目标', '!']]) {
        const control = panel.getByTitle(label, { exact: true })
        if (touch) await control.tap()
        else await control.click()
        expect(await page.evaluate(() => window.__orbrunMapLifecycle.snapshot().sent.at(-1))).toEqual(cm.input(key))
      }
      await page.evaluate(text => window.__orbrunMapLifecycle.receive(text), skills[3])
      await expect(panel).toContainText(/技能\s+等级\s+目标\s+资质/)
    })

    test('localizes inventory tabs and keeps the equipment shortcut', smoke, async ({ page }) => {
      await page.goto('/testbed/map-lifecycle.html' + (touch ? '?preview-touch' : ''))
      await page.waitForFunction(() => !!window.__orbrunMapLifecycle)
      await page.evaluate(flags => window.__orbrunMapLifecycle.receive({ msg: 'menu', tag: 'inventory', flags, total_items: 2,
        title: { text: 'Gear: 1/52 gear slots    (Left/Right/Tab to switch category)' },
        items: [{ text: 'Hand Weapons       (go to first with <blue>)</blue>)', level: 1 },
          { text: 'c - a jade talisman', hotkeys: [99], level: 2 }],
      }), MenuFlag.PAGED_INVENTORY)
      const tabs = page.getByRole('tablist', { name: '背包分类' })
      await expect(tabs.getByRole('tab', { name: /装备 \(\d+\/52\)/ })).toHaveAttribute('aria-selected', 'true')
      await expect(tabs.getByRole('tab', { name: '药水' })).toBeVisible()
      await expect(tabs.getByRole('tab', { name: '卷轴' })).toBeVisible()
      await expect(page.locator('.menu_inventory .body')).toContainText('按键跳至首项：')
      await expect(page.locator('.menu_inventory .body .fg1')).toContainText(')')
    })

    test('localizes a shop and confirmation without changing its answer key', smoke, async ({ page }) => {
      await page.goto('/testbed/map-lifecycle.html' + (touch ? '?preview-touch' : ''))
      await page.waitForFunction(() => !!window.__orbrunMapLifecycle)
      await page.evaluate(() => {
        window.__orbrunMapLifecycle.receive({ msg: 'menu', tag: 'shop', flags: 4, total_items: 1,
          title: { text: "Welcome to <white>Bob</white>'s General Store!" },
          alt_more: '[!] buy|examine items    [/] sort (price)    [Enter] buy marked items',
          items: [{ text: 'a -   <yellow>30</yellow> gold   a potion of curing', hotkeys: [97], level: 2 }],
        })
      })
      await expect(page.getByText('Bob的杂货店', { exact: false })).toBeVisible()
      await expect(page.locator('li').filter({ hasText: /a -\s*30 金币/ })).toBeVisible()
      await expect(page.locator('.menu_shop .more')).toContainText('购买已标记物品')
      const toggle = page.locator('.menu_shop .more-hot').filter({ hasText: '[!]' })
      if (touch) await toggle.tap()
      else await toggle.click()
      expect(await page.evaluate(() => window.__orbrunMapLifecycle.snapshot().sent.at(-1))).toEqual(cm.input('!'))

      await page.evaluate(mode => {
        const game = window.__orbrunMapLifecycle
        game.receive({ msg: 'close_menu' })
        game.receive({ msg: 'msgs', messages: [{ text: 'Really attack? (y/N)', channel: 2, turn: 1 }] })
        game.receive({ msg: 'input_mode', mode })
      }, MouseMode.YESNO)
      const no = page.locator('.prompt-card .chip').filter({ hasText: '否' })
      await expect(page.locator('.prompt-card .text')).toHaveText('确定要攻击吗？ (y/N)')
      await page.screenshot({ path: test.info().outputPath('confirmation.png') })
      if (touch) await no.tap()
      else await no.click()
      expect(await page.evaluate(() => window.__orbrunMapLifecycle.snapshot().sent.at(-1))).toEqual(cm.input('N'))
    })
  })
}
