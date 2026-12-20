import { useEffect, useRef } from 'react'

/**
 * 深色主题背景：深空曜石灰夜空 + 星尘 + 偶尔流星（Canvas 2D）。
 *
 * - 仅在「原生 · 夜间」（html[data-theme='native'][data-scheme='dark']）下绘制；其他主题 / 白天不显示。
 * - 星点：熄灭 → 白色亮起 → 最亮微青绿 → 变白 → 熄灭；缓慢漂移 + 轻微摆动。
 * - 性能：近景柔光用 32×32 离屏 Sprite 绘制，全程不使用 shadowBlur。
 * - 星团占比降到约 28%，绿色插值上限 0.55，整体保持冷白 / 冰青，不抢 UI 的戏。
 * - 流星：12–24 秒一颗，只保留细长尾迹（无头部大圆点、无阴影）。
 * - 尊重 prefers-reduced-motion；页面隐藏时暂停；纯装饰，不拦截交互。
 */

interface StarLayer {
  count: number
  size: [number, number]
  alpha: number
  drift: [number, number]
  sway: [number, number]
  swaySpeed: [number, number]
  twinkle: [number, number]
  parallax: number
  sprite: boolean
}

const LAYERS: StarLayer[] = [
  // 远景：小、暗、慢
  { count: 110, size: [0.45, 0.85], alpha: 0.45, drift: [1.0, 2.4], sway: [3, 6], swaySpeed: [0.3, 0.6], twinkle: [5.0, 9.0], parallax: 3, sprite: false },
  // 中景
  { count: 48, size: [0.7, 1.25], alpha: 0.65, drift: [1.8, 3.8], sway: [4, 9], swaySpeed: [0.35, 0.7], twinkle: [4.0, 7.5], parallax: 8, sprite: false },
  // 近景：少量，用离屏柔光 Sprite
  { count: 16, size: [1.1, 1.75], alpha: 0.85, drift: [2.8, 5.2], sway: [5, 12], swaySpeed: [0.4, 0.8], twinkle: [3.6, 6.4], parallax: 14, sprite: true },
]

// 冷白 ↔ 翡翠绿（test02）
const WHITE: [number, number, number] = [226, 238, 252]
const EMERALD: [number, number, number] = [52, 211, 153]
const GREEN_MIX_MAX = 0.55
const CLUSTER_RATIO = 0.28

interface Star {
  x: number
  y: number
  r: number
  vx: number
  vy: number
  swayAmp: number
  swayW: number
  swayP: number
  twinkleDur: number
  twinklePhase: number
}

interface Shooter {
  x: number
  y: number
  vx: number
  vy: number
  age: number
  maxAge: number
  len: number
}

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min)
}

function gaussian(): number {
  let u = 0
  let v = 0
  while (u === 0) u = Math.random()
  while (v === 0) v = Math.random()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

function makeStars(layer: StarLayer, scale: number, w: number, h: number): Star[] {
  const count = Math.max(6, Math.round(layer.count * scale))
  const clusters = Array.from({ length: 4 + Math.floor(Math.random() * 4) }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: rand(0.05, 0.13),
  }))
  const stars: Star[] = []
  for (let i = 0; i < count; i += 1) {
    let x: number
    let y: number
    if (Math.random() < CLUSTER_RATIO) {
      const c = clusters[Math.floor(Math.random() * clusters.length)]
      x = (((c.x + gaussian() * c.r) % 1) + 1) % 1
      y = (((c.y + gaussian() * c.r) % 1) + 1) % 1
    } else {
      x = Math.random()
      y = Math.random()
    }
    const angle = Math.random() * Math.PI * 2
    const speed = rand(layer.drift[0], layer.drift[1])
    stars.push({
      x,
      y,
      r: rand(layer.size[0], layer.size[1]),
      vx: (Math.cos(angle) * speed) / w,
      vy: (Math.sin(angle) * speed) / h,
      swayAmp: rand(layer.sway[0], layer.sway[1]),
      swayW: rand(layer.swaySpeed[0], layer.swaySpeed[1]),
      swayP: Math.random() * Math.PI * 2,
      twinkleDur: rand(layer.twinkle[0], layer.twinkle[1]),
      twinklePhase: Math.random(),
    })
  }
  return stars
}

/** 闪烁包络：0 → 1 → 0，周期前 15% 与后 15% 熄灭，中间 70% 平滑亮起再熄灭。 */
function twinkleEnvelope(phase: number): number {
  const p = (phase - 0.15) / 0.7
  if (p <= 0 || p >= 1) return 0
  return Math.pow(Math.sin(Math.PI * p), 1.6)
}

export default function BackgroundFX() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true

    // 离屏 32×32 柔光 Sprite：替代每帧 shadowBlur（更高性能，也不糊边）
    const spriteSize = 32
    const glowSprite = document.createElement('canvas')
    glowSprite.width = spriteSize
    glowSprite.height = spriteSize
    const sctx = glowSprite.getContext('2d')
    if (sctx) {
      const grad = sctx.createRadialGradient(16, 16, 0, 16, 16, 16)
      grad.addColorStop(0, 'rgba(235, 248, 255, 0.95)')
      grad.addColorStop(0.22, 'rgba(167, 243, 208, 0.45)')
      grad.addColorStop(0.6, 'rgba(16, 185, 129, 0.10)')
      grad.addColorStop(1, 'rgba(16, 185, 129, 0)')
      sctx.fillStyle = grad
      sctx.fillRect(0, 0, spriteSize, spriteSize)
    }

    let w = 0
    let h = 0
    let raf = 0
    let last = 0
    let px = 0
    let py = 0
    let tx = 0
    let ty = 0
    let stars: Star[][] = []
    let shooters: Shooter[] = []
    let sinceShooter = 0
    let nextShooterIn = rand(8, 16)
    let running = false

    const isActive = () =>
      document.documentElement.dataset.theme === 'native' &&
      document.documentElement.dataset.scheme === 'dark'

    const build = () => {
      w = window.innerWidth
      h = window.innerHeight
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      canvas.width = Math.max(1, Math.round(w * dpr))
      canvas.height = Math.max(1, Math.round(h * dpr))
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const scale = Math.min(1.4, Math.max(0.6, (w * h) / (1440 * 900)))
      stars = LAYERS.map((layer) => makeStars(layer, scale, w, h))
      shooters = []
    }

    const spawnShooter = (): Shooter => {
      const fromLeft = Math.random() < 0.5
      const angle = (Math.PI / 180) * rand(20, 38)
      const speed = rand(820, 1250)
      return {
        x: fromLeft ? rand(-40, w * 0.25) : rand(w * 0.75, w + 40),
        y: rand(-20, h * 0.35),
        vx: (fromLeft ? Math.cos(angle) : -Math.cos(angle)) * speed,
        vy: Math.sin(angle) * speed,
        age: 0,
        maxAge: rand(0.75, 1.25),
        len: rand(120, 210),
      }
    }

    const drawShooters = (dt: number) => {
      for (let i = shooters.length - 1; i >= 0; i -= 1) {
        const sh = shooters[i]
        sh.age += dt
        if (sh.age >= sh.maxAge) {
          shooters.splice(i, 1)
          continue
        }
        sh.x += sh.vx * dt
        sh.y += sh.vy * dt
        if (sh.x < -300 || sh.x > w + 300 || sh.y > h + 300) {
          shooters.splice(i, 1)
          continue
        }
        const t = sh.age / sh.maxAge
        const alpha = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85
        if (alpha <= 0) continue
        const spd = Math.hypot(sh.vx, sh.vy) || 1
        const tailX = sh.x - (sh.vx / spd) * sh.len
        const tailY = sh.y - (sh.vy / spd) * sh.len
        const g = ctx.createLinearGradient(sh.x, sh.y, tailX, tailY)
        g.addColorStop(0, `rgba(235, 248, 255, ${0.85 * alpha})`)
        g.addColorStop(0.3, `rgba(52, 211, 153, ${0.38 * alpha})`)
        g.addColorStop(1, 'rgba(16, 185, 129, 0)')
        ctx.strokeStyle = g
        ctx.lineWidth = 1.4
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(sh.x, sh.y)
        ctx.lineTo(tailX, tailY)
        ctx.stroke()
      }
    }

    const draw = (now: number, dt: number) => {
      const tSec = now / 1000
      if (!reduced) {
        const k = Math.min(1, dt * 2.5)
        px += (tx - px) * k
        py += (ty - py) * k
      }
      ctx.clearRect(0, 0, w, h)
      const margin = 32
      const spanX = w + margin * 2
      const spanY = h + margin * 2
      for (let li = 0; li < LAYERS.length; li += 1) {
        const layer = LAYERS[li]
        const ox = -px * layer.parallax
        const oy = -py * layer.parallax
        for (const star of stars[li]) {
          if (!reduced && dt > 0) {
            star.x += star.vx * dt
            star.y += star.vy * dt
            if (star.x < 0) star.x += 1
            if (star.x >= 1) star.x -= 1
            if (star.y < 0) star.y += 1
            if (star.y >= 1) star.y -= 1
          }
          const phase = (tSec / star.twinkleDur + star.twinklePhase) % 1
          const e = twinkleEnvelope(phase)
          if (e <= 0.01) continue
          let sx = 0
          let sy = 0
          if (!reduced) {
            sx = Math.sin(tSec * star.swayW + star.swayP) * star.swayAmp
            sy = Math.cos(tSec * star.swayW * 0.8 + star.swayP * 1.3) * star.swayAmp * 0.8
          }
          let x = (star.x * spanX + ox + sx) % spanX
          if (x < 0) x += spanX
          x -= margin
          let y = (star.y * spanY + oy + sy) % spanY
          if (y < 0) y += spanY
          y -= margin

          if (layer.sprite) {
            const size = star.r * 9.5
            ctx.globalAlpha = layer.alpha * e
            ctx.drawImage(glowSprite, x - size / 2, y - size / 2, size, size)
            ctx.globalAlpha = 1
          } else {
            // 峰值最高仅插值 0.55，保证整体冷白 / 冰青、不抢戏
            const mix = e * GREEN_MIX_MAX
            const r = Math.round(WHITE[0] + (EMERALD[0] - WHITE[0]) * mix)
            const g = Math.round(WHITE[1] + (EMERALD[1] - WHITE[1]) * mix)
            const b = Math.round(WHITE[2] + (EMERALD[2] - WHITE[2]) * mix)
            ctx.beginPath()
            ctx.arc(x, y, star.r, 0, Math.PI * 2)
            ctx.fillStyle = `rgba(${r},${g},${b},${layer.alpha * e})`
            ctx.fill()
          }
        }
      }

      if (!reduced && dt > 0) {
        sinceShooter += dt
        if (sinceShooter >= nextShooterIn && shooters.length < 1) {
          shooters.push(spawnShooter())
          sinceShooter = 0
          nextShooterIn = rand(12, 24)
        }
        drawShooters(dt)
      }
    }

    const loop = (now: number) => {
      if (!running) return
      const dt = last === 0 ? 0 : Math.min(0.05, (now - last) / 1000)
      last = now
      draw(now, dt)
      raf = requestAnimationFrame(loop)
    }

    const start = () => {
      if (running) return
      if (!isActive()) {
        ctx.clearRect(0, 0, w, h)
        return
      }
      if (reduced) {
        draw(12_000, 0)
        return
      }
      running = true
      last = 0
      raf = requestAnimationFrame(loop)
    }

    const stop = () => {
      running = false
      if (raf) cancelAnimationFrame(raf)
      raf = 0
      ctx.clearRect(0, 0, w, h)
    }

    const onResize = () => {
      build()
      if (reduced) draw(12_000, 0)
    }

    const onPointer = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      tx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2
      ty = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2
    }

    const onVisibility = () => {
      if (document.hidden) {
        if (raf) cancelAnimationFrame(raf)
        raf = 0
      } else if (running && !reduced) {
        last = 0
        raf = requestAnimationFrame(loop)
      }
    }

    const observer = new MutationObserver(() => {
      if (isActive()) start()
      else stop()
    })

    build()
    start()
    window.addEventListener('resize', onResize)
    window.addEventListener('pointermove', onPointer, { passive: true })
    document.addEventListener('visibilitychange', onVisibility)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-scheme'] })

    return () => {
      stop()
      observer.disconnect()
      window.removeEventListener('resize', onResize)
      window.removeEventListener('pointermove', onPointer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  return (
    <div className="bg-fx pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      <canvas ref={canvasRef} className="h-full w-full" />
    </div>
  )
}
