import { afterEach, expect, it, vi } from 'vitest'
import { downloadOSP } from '../src/audio/store'
import { OSP_URL } from '../src/audio/osp-source'

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

const partSize = 1024 * 1024
const version = 'Thu, 26 Nov 2026 21:53:45 GMT'
const headers = (length: number, modified = version) => ({
  'content-type': 'application/zip', 'content-length': String(length), 'last-modified': modified,
})

it('combines verified ranges in archive order, not completion order', async () => {
  vi.stubEnv('VITE_ZH_DEMO_OSP', '1')
  const size = partSize * 2 + 1
  let finishMiddle!: (response: Response) => void
  const fetcher = vi.fn<typeof fetch>(async (_url, options) => {
    const range = new Headers(options?.headers).get('Range')
    if (!range) return new Response(new Uint8Array([0]), { headers: headers(size) })
    if (range === `bytes=0-${partSize - 1}`) return new Response(new Uint8Array(partSize).fill(1), { status: 206, headers: headers(partSize) })
    if (range === `bytes=${partSize}-${partSize * 2 - 1}`) return new Promise(resolve => { finishMiddle = resolve })
    expect(range).toBe(`bytes=${partSize * 2}-${size - 1}`)
    return new Response(new Uint8Array([3]), { status: 206, headers: headers(1) })
  })
  vi.stubGlobal('fetch', fetcher)
  const complete = downloadOSP(new AbortController().signal, bytes => {
    if (bytes === partSize + 1) finishMiddle(new Response(new Uint8Array(partSize).fill(2), { status: 206, headers: headers(partSize) }))
  })
  const result = new Uint8Array(await (await complete).arrayBuffer())
  expect(result.length).toBe(size)
  expect([result[0], result[partSize], result[partSize * 2]]).toEqual([1, 2, 3])
  expect(fetcher.mock.calls.every(([url]) => url === OSP_URL)).toBe(true)
})

it.each([200, 206])('falls back to a full download if a range is ignored or the archive changes (%i)', async status => {
  vi.stubEnv('VITE_ZH_DEMO_OSP', '1')
  const fetcher = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(new Uint8Array([0]), { headers: headers(partSize + 1) }))
    .mockResolvedValueOnce(new Response(new Uint8Array([0]), { status, headers: headers(partSize, 'Fri, 27 Nov 2026 21:53:45 GMT') }))
    .mockResolvedValueOnce(new Response(new Uint8Array([1, 2]), { headers: headers(2) }))
  vi.stubGlobal('fetch', fetcher)
  const pack = await downloadOSP(new AbortController().signal, () => {})
  expect(new Uint8Array(await pack.arrayBuffer())).toEqual(new Uint8Array([1, 2]))
  expect(fetcher.mock.calls.map(([, options]) => new Headers(options?.headers).has('Range'))).toEqual([false, true, false])
})

it('allows a slow transfer to exceed two minutes as long as bytes still arrive', async () => {
  vi.useFakeTimers()
  let stream!: ReadableStreamDefaultController<Uint8Array>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(new ReadableStream({ start: c => { stream = c } }),
    { headers: { 'content-type': 'application/zip', 'content-length': '6' } })))
  const progress = vi.fn()
  const pack = downloadOSP(new AbortController().signal, progress)
  for (let i = 0; i < 6; i++) {
    await vi.advanceTimersByTimeAsync(25_000)
    stream.enqueue(new Uint8Array([i]))
  }
  stream.close()
  expect((await pack).size).toBe(6)
  expect(progress).toHaveBeenLastCalledWith(6)
})

it('aborts a stalled request and reports a download timeout', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', vi.fn((_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
  })))
  const check = expect(downloadOSP(new AbortController().signal, () => {})).rejects.toThrow('download timed out')
  await vi.advanceTimersByTimeAsync(30_000)
  await check
})
