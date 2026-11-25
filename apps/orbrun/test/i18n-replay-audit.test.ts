import { readdirSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { stripDcss } from '../src/game/dcss-colors'
import { setLang } from '../src/i18n'
import { gameMessageText, isGameTextChannel } from '../src/i18n/messages'

type Message = { msg: string; messages?: { text: string; channel?: number }[] }
type Clip = { version: string; initial: Message[]; frames: { messages: Message[] }[] }

// Opt-in report, not a release gate. Clips don't exercise every surface or
// represent the exact Stable/Trunk engine pins. Dedupe by visible source text.
it.skipIf(process.env.I18N_AUDIT !== '1')('reports observed replay-message coverage', async () => {
  const dir = new URL('../public/menu/clips/', import.meta.url)
  const seen = new Map<string, boolean>()
  const builds = new Set<string>()
  let clips = 0
  await setLang('zh')
  try {
    for (const name of readdirSync(dir).filter(f => f.endsWith('.json'))) {
      const clip = JSON.parse(readFileSync(new URL(name, dir), 'utf8')) as Clip
      clips++
      builds.add(clip.version)
      for (const m of [...clip.initial, ...clip.frames.flatMap(f => f.messages)]) {
        if (m.msg !== 'msgs') continue
        for (const { text, channel } of m.messages ?? []) {
          if (!isGameTextChannel(channel)) continue
          const source = stripDcss(text).trim()
          if (!/[a-z]/i.test(source) || /^--more--$/i.test(source)) continue
          const zh = gameMessageText(text, channel)
          const hit = zh !== text && /\p{Script=Han}/u.test(zh)
          seen.set(source, (seen.get(source) ?? true) && hit)
        }
      }
    }
  } finally {
    await setLang('en')
  }
  const misses = [...seen].filter(([, hit]) => !hit).map(([source]) => source)
  expect(seen.size).toBeGreaterThan(0)
  console.info({ clips, builds: builds.size, translated: seen.size - misses.length, distinct: seen.size,
    percent: (100 * (seen.size - misses.length) / seen.size).toFixed(1), exampleMisses: misses.slice(0, 16) })
})
