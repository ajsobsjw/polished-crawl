import app from './index'
import { MAX_PACK_BYTES, OSP_DEMO_PATH, OSP_URL } from '../src/audio/osp-source'

// Workers needs a native fixed-length stream to preserve Content-Length.
declare const FixedLengthStream: undefined | (new (length: number) => TransformStream<Uint8Array, Uint8Array>)

/** Only the isolated Pages demo uses this entry point. Never proxy a caller-supplied URL or header. */
export async function serveOSP(request: Request, upstreamFetch = fetch): Promise<Response> {
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } })
  const failure = (reason: string) => new Response('OSP upstream unavailable', { status: 502, headers: { 'Cache-Control': 'no-store', 'X-OSP-Error': reason } })
  try {
    const upstream = await upstreamFetch(OSP_URL, { redirect: 'error', headers: { 'Accept-Encoding': 'identity' } })
    const size = Number(upstream.headers.get('content-length'))
    if (upstream.status !== 200 || !upstream.body || upstream.headers.get('content-encoding') ||
        !/^application\/zip(?:;|$)/i.test(upstream.headers.get('content-type') ?? '') ||
        !Number.isSafeInteger(size) || size < 1 || size > MAX_PACK_BYTES) {
      void upstream.body?.cancel().catch(() => {})
      console.warn('OSP origin response rejected', upstream.status, size, upstream.headers.get('content-type'), upstream.headers.get('content-encoding'))
      return failure(upstream.status !== 200 ? `origin-${upstream.status}` : 'invalid-archive-headers')
    }
    let remaining = size
    const stream = typeof FixedLengthStream !== 'undefined' ? new FixedLengthStream(size) : new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, sink) {
        remaining -= chunk.byteLength
        if (remaining < 0) throw new Error('Oversized OSP response')
        sink.enqueue(chunk)
      },
      flush() { if (remaining !== 0) throw new Error('Incomplete OSP response') },
    })
    const body = upstream.body.pipeThrough(stream)
    return new Response(body, { headers: {
      'Content-Type': 'application/zip', 'Content-Length': String(size),
      'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=3600',
    } })
  } catch (error) {
    console.warn('OSP origin fetch failed', error)
    return failure('request-failed')
  }
}

export default {
  fetch(request: Request, env: Parameters<typeof app.fetch>[1]) {
    return new URL(request.url).pathname === OSP_DEMO_PATH ? serveOSP(request) : app.fetch(request, env)
  },
}
