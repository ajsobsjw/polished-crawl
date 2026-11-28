import { expect } from '@playwright/test'
import { cm, MouseMode } from '../../packages/webtiles/src/protocol'
import { smoke, test } from './fixtures'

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

    test('localizes a shop and confirmation without changing its answer key', smoke, async ({ page }) => {
      await page.goto('/testbed/map-lifecycle.html' + (touch ? '?preview-touch' : ''))
      await page.waitForFunction(() => !!window.__orbrunMapLifecycle)
      await page.evaluate(() => {
        window.__orbrunMapLifecycle.receive({ msg: 'menu', tag: 'shop', flags: 4, total_items: 1,
          title: { text: "Welcome to Bob's General Store!" },
          items: [{ text: 'a -   30 gold   a potion of curing', hotkeys: [97], level: 2 }],
        })
      })
      await expect(page.getByText('Bob的杂货店', { exact: false })).toBeVisible()
      await expect(page.locator('li').filter({ hasText: /a -\s*30 金币/ })).toBeVisible()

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
