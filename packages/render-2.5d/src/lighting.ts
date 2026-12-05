export { lightingFor, lightPulse, type Light, type Emitter, type LightPool } from '@orbrun/scene'
import { cellKey, lightReaches, lightingFor, type Billboard, type Emitter, type Scene, type SceneCell, type TileSource } from '@orbrun/scene'
import { groundDepth, planeRect, project, type Projection, type SurfaceRect } from './projection.js'
import { releaseRaster, type Context2d, type SurfaceLighting } from './tiles.js'
import { wallHeight } from './wall-depth.js'
import { nativeSpellArt } from './spell-presentation.js'
export function lightField(scene: Scene) { return lightingFor(scene).field }

export const LIGHT_INTENSITY = { min: 0.1, max: 2, default: 1 }

export const glowRadius = (source: Emitter) => Math.max(0.65, Math.min(6, source.radius * 0.85))

export const overlaps = (a: SurfaceRect, b: SurfaceRect) => a.x < b.x + b.width && a.x + a.width > b.x
  && a.y < b.y + b.height && a.y + a.height > b.y

/** Locate the visible art, rather than the floor below a standing emitter. */
type ActorPosition = (b: Billboard) => { x: number; y: number }
export function glowCenter(scene: Scene, p: Projection, source: Emitter, tiles?: TileSource | null, position?: ActorPosition, candidates: readonly Billboard[] = scene.billboards) {
  const cell = scene.cells.get(cellKey(source.x, source.y))
  const billboard = candidates.find(b => b.x === source.x && b.y === source.y && b.life?.lights?.some(l =>
    l.radius === source.radius && l.colour[0] === source.colour[0] && l.colour[1] === source.colour[1] && l.colour[2] === source.colour[2]))
  if (!billboard && cell?.occluder) {
    const z = wallHeight(scene, cell, p.tilt, p.corridorCutaway)
    const roof = planeRect(p, cell.x, cell.y, z, 1)
    return { x: roof.x + roof.width / 2, y: roof.y + roof.height * 0.4 }
  }
  if (billboard || cell?.stance === 'upright' || cell?.freestanding) {
    const anchor = billboard && position ? position(billboard) : source
    const q = project(p, anchor.x, anchor.y + 0.3)
    const id = billboard?.tile ?? cell?.featureTile
    const art = id === undefined ? undefined : tiles?.tile(id)
    return {
      x: q.x + (art ? (art.ox + art.w / 2) / art.cell - 0.5 : 0) * p.scale,
      y: q.y + (art ? (art.oy + art.h / 2) / art.cell - 1 : -0.5) * p.scale - (billboard?.kind === 'cloud' ? p.scale * 0.15 : 0),
    }
  }
  return project(p, source.x, source.y)
}

type Canvas = HTMLCanvasElement | OffscreenCanvas
const surface = (width: number, height: number): Canvas | null => typeof OffscreenCanvas !== 'undefined'
  ? new OffscreenCanvas(width, height)
  : typeof document !== 'undefined' ? Object.assign(document.createElement('canvas'), { width, height }) : null

// As in upstream fa75359b, cap the soft field's texels per tile even when
// zoomed in. The final sprite art and its clip are independent of this field.
const LIGHT_TEXELS_PER_TILE = 6
const SOURCE_PIXELS = 2 * 1024 * 1024
const SAMPLE_PIXELS = 2 * 1024 * 1024
const SAMPLE_COUNT = 256

interface LightStamp {
  canvas: Canvas
  geometry: number[]
  radius: number
  blur: number
}

/** A single continuous light field for floors, raised terrain and standing art.
 * Only reachability is cell-based; colour and falloff are sampled per pixel.
 * Texture samples never enter the tile cache, so flicker/afterglows stay fluid. */
export class DungeonLighting implements SurfaceLighting {
  compact = false
  private canvas: Canvas | null = null
  private samples = new Map<string, { canvases: Canvas[]; used: number }>()
  private samplePixels = 0
  private sampleCount = 0
  private stamps = new Map<string, LightStamp>()
  private stampPixels = 0
  private geometry: number[] = []
  private scene: Scene | null = null
  private revision = -1
  private billboardsAt = new Map<ReturnType<typeof cellKey>, Billboard[]>()
  private reachable = new Map<string, SceneCell[]>()
  private pad = 0
  private scale = 0.5
  private bounds: SurfaceRect[] = []
  active = false

  build(scene: Scene, p: Projection, sources: Emitter[], time: number, animate: boolean, tiles?: TileSource | null, position?: ActorPosition,
    receives = (cell: SceneCell) => cell.visibility === 'visible') {
    this.active = false
    for (const pool of this.samples.values()) pool.used = 0
    this.bounds.length = 0
    if (!sources.length) return
    if (scene !== this.scene || scene.revision !== this.revision) {
      this.reachable.clear()
      this.billboardsAt.clear()
      for (const b of scene.billboards) {
        const key = cellKey(b.x, b.y)
        const at = this.billboardsAt.get(key)
        if (at) at.push(b)
        else this.billboardsAt.set(key, [b])
      }
      this.scene = scene; this.revision = scene.revision
    }
    this.pad = Math.ceil(p.scale * 3)
    this.scale = Math.min(0.5, LIGHT_TEXELS_PER_TILE / p.scale)
    const width = Math.ceil((p.width + this.pad * 2) * this.scale), height = Math.ceil((p.height + this.pad * 2) * this.scale)
    this.canvas ??= surface(width, height)
    if (!this.canvas) return
    if (this.canvas.width !== width || this.canvas.height !== height) { this.canvas.width = width; this.canvas.height = height }
    const ctx = this.canvas.getContext('2d') as Context2d | null
    if (!ctx) return
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, width, height)
    ctx.setTransform(this.scale, 0, 0, this.scale, this.pad * this.scale, this.pad * this.scale)
    ctx.globalCompositeOperation = 'screen'
    // Several lights often overlap the same receiver. Project it once for all
    // of them, including the headroom at an actor's interpolated position.
    // Keep stamp geometry in dungeon coordinates: subpixel camera movement
    // alone must not invalidate every light's cached mask.
    const local = { ...p, x: 0, y: 0, width: 0, height: 0 }
    const origin = project(p, 0, 0)
    const depth = groundDepth(p.tilt) * p.scale
    const elevation = p.tilt === null ? 0 : Math.cos(p.tilt) * p.scale
    const headroom = (x: number, y: number): SurfaceRect => {
      const foot = project(local, x, y + 0.3)
      return { x: foot.x - p.scale / 2, y: foot.y - p.scale * 1.2, width: p.scale, height: p.scale * 1.2 }
    }
    const receivers = new Map<SceneCell, SurfaceRect[]>()
    const receiver = (cell: SceneCell) => {
      let rects = receivers.get(cell)
      if (rects) return rects
      rects = []
      if (receives(cell)) {
        const z = cell.occluder ? wallHeight(scene, cell, p.tilt, p.corridorCutaway) : 0
        const corner = project(local, cell.x - 0.5, cell.y - 0.5, z)
        rects.push({ ...corner, width: p.scale, height: depth + z * elevation })
        const actors = this.billboardsAt.get(cellKey(cell.x, cell.y))
        let hasActor = false
        if (actors) for (const actor of actors) {
          if (nativeSpellArt(actor)) continue
          if (!hasActor) rects.push(headroom(cell.x, cell.y))
          hasActor = true
          const anchor = position?.(actor)
          if (anchor && (anchor.x !== cell.x || anchor.y !== cell.y)) rects.push(headroom(anchor.x, anchor.y))
        }
        if (!hasActor && !cell.life?.spawn && (cell.stance === 'upright' || cell.freestanding)) rects.push(headroom(cell.x, cell.y))
      }
      receivers.set(cell, rects)
      return rects
    }
    for (const source of sources) {
      const candidates = this.billboardsAt.get(cellKey(source.x, source.y))
      const center = glowCenter(scene, local, source, tiles, position, candidates ?? []), radius = glowRadius(source) * p.scale
      const q = { x: center.x + origin.x, y: center.y + origin.y }
      if (q.x + radius < -this.pad || q.x - radius > p.width + this.pad || q.y + radius < -this.pad || q.y - radius > p.height + this.pad) continue
      const phase = source.x * 2.31 + source.y * 1.73
      const pulse = !animate ? 1 : source.pulse === 'fire'
        ? 0.94 + Math.sin(time * 1.7 + phase) * 0.04 + Math.sin(time * 3.1 + phase) * 0.02
        : source.pulse === 'electric' ? 0.94 + Math.sin(time * 4 + phase) * 0.06
          : source.pulse === 'slow' ? 0.94 + Math.sin(time * 1.2 + phase) * 0.06 : 1
      const blur = p.scale * 0.13
      const pixels = Math.ceil((radius * 2 + blur * 4) * this.scale), size = pixels / this.scale
      const left = center.x - size / 2, top = center.y - size / 2
      const geometry = this.geometry
      geometry.length = 0
      for (const cell of this.reachableCells(scene, source)) for (const rect of receiver(cell)) {
        geometry.push(rect.x - left, rect.y - top, rect.width, rect.height)
      }
      if (!geometry.length) continue
      const colour = source.colour.join(',')
      const gain = Math.max(1, source.power)
      const key = `${source.x},${source.y}:${source.radius}:${colour}:${gain}`
      const stamp = this.stamp(key, pixels, radius, blur, colour, gain, geometry)
      if (!stamp) continue
      ctx.globalAlpha = Math.max(0, source.power * pulse / gain)
      const x = left + origin.x, y = top + origin.y
      ctx.drawImage(stamp, x, y, size, size)
      // Include the entire source surface plus a filtering texel. This is a
      // conservative bound, including blurred masks and moving actor headroom.
      const gutter = 0.5 / this.scale
      this.bounds.push({ x: x - gutter, y: y - gutter, width: size + 2 * gutter, height: size + 2 * gutter })
      this.active = true
    }
  }

  private reachableCells(scene: Scene, source: Emitter) {
    // A moving projectile changes its own entry without invalidating the
    // other lights. Exposure still changes independently during LOS fades.
    const key = `${source.x},${source.y}:${source.radius}`
    let cells = this.reachable.get(key)
    if (cells) return cells
    this.reachable.set(key, cells = [])
    if (scene.cells.get(cellKey(source.x, source.y))?.visibility !== 'visible') return cells
    const glow = glowRadius(source), radius = Math.ceil(glow + 1), limit = (glow + 1.4) ** 2
    for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
      // Include cells whose edge intersects the gradient.
      if (dx * dx + dy * dy >= limit) continue
      const cell = scene.cells.get(cellKey(source.x + dx, source.y + dy))
      if (cell && cell.visibility !== 'unseen' && cell.kind !== 'unknown' && lightReaches(scene, source, cell)) cells.push(cell)
    }
    return cells
  }

  /** Crop the ground blend to the part of the viewport touched by light. */
  groundArea({ width, height }: Projection): SurfaceRect | undefined {
    let left = width, top = height, right = 0, bottom = 0
    for (const b of this.bounds) {
      left = Math.min(left, b.x); top = Math.min(top, b.y)
      right = Math.max(right, b.x + b.width); bottom = Math.max(bottom, b.y + b.height)
    }
    const x = Math.max(0, Math.floor(left)), y = Math.max(0, Math.floor(top))
    const w = Math.min(width, Math.ceil(right)) - x, h = Math.min(height, Math.ceil(bottom)) - y
    if (w > 0 && h > 0) return { x, y, width: w, height: h }
  }

  /** Only the feathered silhouette is cached. Source positions, LOS fades,
   * intensity and pulse are evaluated on every draw, including afterglows. */
  private stamp(key: string, size: number, radius: number, blur: number, colour: string, gain: number, geometry: number[]) {
    let stamp = this.stamps.get(key)
    const previous = stamp?.geometry
    if (stamp && stamp.canvas.width === size && stamp.radius === radius && stamp.blur === blur
      && previous?.length === geometry.length && geometry.every((v, i) => Math.abs(v - previous[i]) < 0.01)) return stamp.canvas
    if (!stamp || stamp.canvas.width !== size) {
      if (stamp) { this.stampPixels -= stamp.canvas.width ** 2; this.stamps.delete(key); releaseRaster(stamp.canvas) }
      while (this.stamps.size && (this.stamps.size >= 256 || this.stampPixels + size * size > SOURCE_PIXELS)) {
        const oldest = this.stamps.keys().next().value!
        const evicted = this.stamps.get(oldest)!.canvas
        this.stampPixels -= evicted.width ** 2
        this.stamps.delete(oldest)
        releaseRaster(evicted)
      }
      const canvas = surface(size, size)
      if (!canvas) return null
      stamp = { canvas, radius, blur, geometry: [] }
      this.stamps.set(key, stamp); this.stampPixels += size * size
    }
    const ink = stamp.canvas.getContext('2d') as Context2d | null
    if (!ink) return null
    ink.globalCompositeOperation = 'source-over'; ink.clearRect(0, 0, size, size)
    const gradient = ink.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, radius * this.scale)
    for (const [at, opacity] of [[0, 0.42], [0.25, 0.29], [0.55, 0.1], [0.8, 0.015], [1, 0]]) gradient.addColorStop(at, `rgba(${colour},${0.65 * gain * opacity})`)
    ink.fillStyle = gradient; ink.fillRect(0, 0, size, size)
    // Feather directly into the stamp, avoiding a snapshot of a shared
    // scratch canvas for every light in a burst.
    ink.save()
    ink.scale(this.scale, this.scale)
    ink.globalCompositeOperation = 'destination-in'; ink.filter = `blur(${blur * this.scale}px)`
    ink.beginPath()
    for (let i = 0; i < geometry.length; i += 4) ink.rect(geometry[i], geometry[i + 1], geometry[i + 2], geometry[i + 3])
    ink.fillStyle = '#fff'; ink.fill()
    ink.restore()
    this.geometry = stamp.geometry
    stamp.geometry = geometry; stamp.radius = radius; stamp.blur = blur
    return stamp.canvas
  }

  draw(ctx: Context2d, rect: SurfaceRect, mask?: Canvas, sample = rect) {
    if (!this.active || !this.canvas || rect.width <= 0 || rect.height <= 0) return
    if (!this.bounds.some(b => overlaps(sample, b))) return
    const sx = (sample.x + this.pad) * this.scale, sy = (sample.y + this.pad) * this.scale
    const sw = sample.width * this.scale, sh = sample.height * this.scale
    let ink = this.canvas
    if (mask) {
      // Downsample only the soft tint. The sprite itself was already drawn.
      const width = this.compact ? Math.ceil(mask.width / 2) : mask.width
      const height = this.compact ? Math.ceil(mask.height / 2) : mask.height
      const key = `${width}:${height}`
      let pool = this.samples.get(key)
      let canvas = pool?.canvases[pool.used]
      if (!canvas) {
        // Drop cold sizes before allocating. Never repaint a submitted sample
        // in the same frame: that can force a separate GPU snapshot per actor.
        for (const [size, idle] of this.samples) {
          if (this.sampleCount < SAMPLE_COUNT && this.samplePixels + width * height <= SAMPLE_PIXELS) break
          if (idle.used || idle === pool) continue
          this.samples.delete(size)
          this.sampleCount -= idle.canvases.length
          this.samplePixels -= idle.canvases.length * idle.canvases[0].width * idle.canvases[0].height
          for (const canvas of idle.canvases) releaseRaster(canvas)
        }
        // The actor was already drawn; only its additive lighting is optional.
        if (this.sampleCount >= SAMPLE_COUNT || this.samplePixels + width * height > SAMPLE_PIXELS) return
        const created = surface(width, height)
        if (!created) return
        if (!pool) this.samples.set(key, pool = { canvases: [], used: 0 })
        canvas = created; pool.canvases.push(canvas); this.samplePixels += width * height; this.sampleCount++
      }
      pool!.used++
      const scratch = canvas.getContext('2d') as Context2d | null
      if (!scratch) return
      scratch.globalCompositeOperation = 'source-over'; scratch.clearRect(0, 0, width, height)
      scratch.drawImage(this.canvas, sx, sy, sw, sh, 0, 0, width, height)
      scratch.globalCompositeOperation = 'destination-in'
      scratch.drawImage(mask, 0, 0, width, height)
      ink = canvas
    }
    ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.imageSmoothingEnabled = true
    if (mask) ctx.drawImage(ink, rect.x, rect.y, rect.width, rect.height)
    else ctx.drawImage(ink, sx, sy, sw, sh, rect.x, rect.y, rect.width, rect.height)
    ctx.restore()
  }

  clear() {
    if (this.canvas) releaseRaster(this.canvas)
    for (const stamp of this.stamps.values()) releaseRaster(stamp.canvas)
    for (const pool of this.samples.values()) for (const canvas of pool.canvases) releaseRaster(canvas)
    this.canvas = null; this.stamps.clear(); this.stampPixels = 0; this.samples.clear(); this.samplePixels = this.sampleCount = 0
    this.geometry = []; this.billboardsAt.clear(); this.bounds.length = 0; this.scene = null; this.reachable.clear(); this.revision = -1; this.active = false
  }
}
