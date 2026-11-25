import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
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
  const withLatin = new Map<string, Set<string>>()
  const byChannel = new Map<number, Map<string, boolean>>()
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
          // This is a review queue, not a failure: legitimate names, shortcut
          // keys and unidentified scroll labels can contain Latin letters.
          const displayed = stripDcss(zh)
          if (hit && /\b[A-Za-z]{2,}\b/.test(displayed)) {
            const variants = withLatin.get(source) ?? new Set<string>()
            variants.add(displayed)
            withLatin.set(source, variants)
          }
          seen.set(source, (seen.get(source) ?? true) && hit)
          const entries = byChannel.get(channel!) ?? new Map<string, boolean>()
          entries.set(source, (entries.get(source) ?? true) && hit)
          byChannel.set(channel!, entries)
        }
      }
    }
  } finally {
    await setLang('en')
  }
  const misses = [...seen].filter(([, hit]) => !hit).map(([source]) => source)
  if (process.env.I18N_MISSES_OUT) writeFileSync(process.env.I18N_MISSES_OUT, JSON.stringify(misses, null, 2) + '\n')
  const mixedReview = [...withLatin].map(([source, variants]) => ({ source, displayed: [...variants] }))
  if (process.env.I18N_MIXED_OUT) writeFileSync(process.env.I18N_MIXED_OUT, JSON.stringify(mixedReview, null, 2) + '\n')
  expect(seen.size).toBeGreaterThan(0)
  console.info({ clips, builds: builds.size, translated: seen.size - misses.length, distinct: seen.size,
    percent: (100 * (seen.size - misses.length) / seen.size).toFixed(1),
    mixedReview: mixedReview.length, exampleMisses: misses.slice(0, 16) })
  console.info('replay coverage by channel', [...byChannel].sort(([a], [b]) => a - b).map(([channel, entries]) => ({
    channel, translated: [...entries.values()].filter(Boolean).length, distinct: entries.size,
  })))
})
