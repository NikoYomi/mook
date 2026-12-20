import { useEffect, useRef } from 'react'

/**
 * 深色主题背景：深蓝夜空 + 三层飘动星尘 + 偶尔的流星（Canvas 2D）。
 *
 * - 只在 html[data-theme='dark'] 下绘制；亮色 / Claude / ChatGPT / DeepSeek 主题不显示。
 * - 星点：熄灭 → 慢慢亮起（白）→ 最亮（绿）→ 变白 → 熄灭，循环；同时自然飘动 + 轻微摆动。
 * - 分布：均匀随机 + 局部星团，疏密有变化；三层不同大小 / 亮度 / 速度 / 视差。
 * - 流星：每隔几秒随机出现一颗，斜向划过，带渐隐尾迹。
 * - 尊重 prefers-reduced-motion；页面隐藏时暂停；纯装饰，不拦截交互。
 */

interface StarLayer {
  count: number
  size: [number, number]
  /** 最亮时的最大不透明度 */
  alpha: number
  /** 漂移速度（px/s，范围） */
  drift: [number, number]
  /** 摆动幅度（px）与角速度（rad/s，范围） */
  sway: [number, number]
  swaySpeed: [number, number]
  /** 闪烁周期（秒，范围） */
  twinkle: [number, number]
  /** 鼠标视差系数（px） */
  parallax: number
  /** 最亮时柔光半径（0 表示不发光） */
  glow: number
}

const LAYERS: StarLayer[] = [
  // 远景：极小，慢速闪烁
  { count: 140, size: [0.35, 0.8], alpha: 0.55, drift: [1.2, 3.0], sway: [3, 7], swaySpeed: [0.35, 0.7], twinkle: [4.5, 8.5], parallax: 4, glow: 0 },
  // 中景：淡绿 / 青白，缓慢漂移
  { count: 64, size: [0.6, 1.25], alpha: 0.75, drift: [2.2, 4.8], sway: [4, 10], swaySpeed: [0.4, 0.8], twinkle: [3.6, 7.0], parallax: 10, glow: 0 },
  // 近景：稍大，带一点柔光
  { count: 20, size: [1.0, 1.9], alpha: 0.95, drift: [3.5, 6.5], sway: [6, 14], swaySpeed: [0.45, 0.9], twinkle: [3.0, 5.8], parallax: 17, glow: 6 },
]

// 颜色：低亮时冷白 → 最亮时绿色
const WHITE: [number, number, number] = [228, 240, 255]
const GREEN: [number, number, number] = [74, 222, 128]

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
  width: number
}

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min)
}

/** Box-Muller 正态分布（用于星团散点） */
function gaussian(): number {
  let u = 0
  let v = 0
  while (u === 0) u = Math.random()
  while (v === 0) v = Math.random()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

function makeStars(layer: StarLayer, scale: number, w: number, h: number): Star[] {
  const count = Math.max(4, Math.round(layer.count * scale))
  // 每层 4–7 个随机星团：一部分星星聚集在星团附近，其余均匀散落
  const clusters = Array.from({ length: 4 + Math.floor(Math.random() * 4) }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: rand(0.05, 0.13),
  }))
  const stars: Star[] = []
  for (let i = 0; i < count; i += 1) {
    let x: number
    let y: number
    if (Math.random() < 0.55) {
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

/**
 * 闪烁包络：0 → 1 → 0，带一小段熄灭间隙。
 * 周期内前 15% 与后 15% 熄灭，中间 70% 平滑亮起再熄灭。
 */
function twinkleEnvelope(phase: number): number {
  const p = (phase - 0.15) / 0.7
  if (p <= 0 || p >= 1) return 0
  const s = Math.sin(Math.PI * p)
  return Math.pow(s, 1.5)
}

function spawnShooter(w: number, h: number): Shooter {
  const fromLeft = Math.random() < 0.5
  // 与水平线夹角 18°–42°，斜向下划过
  const angle = (Math.PI / 180) * rand(18, 42)
  const speed = rand(900, 1400)
  const dx = fromLeft ? Math.cos(angle) : -Math.cos(angle)
  const dy = Math.sin(angle)
  const startX = fromLeft ? rand(-60, w * 0.22) : rand(w * 0.78, w + 60)
  const startY = rand(-30, h * 0.42)
  return {
    x: startX,
    y: startY,
    vx: dx * speed,
    vy: dy * speed,
    age: 0,
    maxAge: rand(0.75, 1.35),
    len: rand(130, 240),
    width: rand(1.4, 2.2),
  }
}

export default function BackgroundFX() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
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
    let nextShooterIn = rand(1.5, 4.0)
    let running = false

    const isDark = () => document.documentElement.dataset.theme === 'dark'

    const build = () => {
      w = window.innerWidth
      h = window.innerHeight
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      canvas.width = Math.max(1, Math.round(w * dpr))
      canvas.height = Math.max(1, Math.round(h * dpr))
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const scale = Math.min(1.6, Math.max(0.55, (w * h) / (1440 * 900)))
      stars = LAYERS.map((layer) => makeStars(layer, scale, w, h))
      shooters = []
    }

    const drawShooters = (dt: number) => {
      for (let i = shooters.length - 1; i >= 0; i -= 1) {
        const s = shooters[i]
        s.age += dt
        if (s.age >= s.maxAge) {
          shooters.splice(i, 1)
          continue
        }
        s.x += s.vx * dt
        s.y += s.vy * dt
        if (s.x < -300 || s.x > w + 300 || s.y > h + 300) {
          shooters.splice(i, 1)
          continue
        }
        const t = s.age / s.maxAge
        const alpha = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85
        if (alpha <= 0) continue
        const speed = Math.hypot(s.vx, s.vy) || 1
        const ux = s.vx / speed
        const uy = s.vy / speed
        const tailX = s.x - ux * s.len
        const tailY = s.y - uy * s.len
        const grad = ctx.createLinearGradient(s.x, s.y, tailX, tailY)
        grad.addColorStop(0, `rgba(236, 250, 255, ${0.98 * alpha})`)
        grad.addColorStop(0.25, `rgba(150, 240, 195, ${0.62 * alpha})`)
        grad.addColorStop(1, 'rgba(74, 222, 128, 0)')
        ctx.strokeStyle = grad
        ctx.lineWidth = s.width
        ctx.lineCap = 'round'
        ctx.shadowBlur = 10
        ctx.shadowColor = `rgba(120, 240, 190, ${0.6 * alpha})`
        ctx.beginPath()
        ctx.moveTo(s.x, s.y)
        ctx.lineTo(tailX, tailY)
        ctx.stroke()
        // 头部亮点
        ctx.beginPath()
        ctx.arc(s.x, s.y, s.width * 1.1, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(240, 255, 250, ${0.95 * alpha})`
        ctx.fill()
        ctx.shadowBlur = 0
      }
    }

    const draw = (now: number, dt: number) => {
      const tSec = now / 1000
      if (!reduced) {
        // 视差平滑跟随鼠标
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
          // 闪烁周期：熄灭 → 白色亮起 → 最亮绿色 → 变白 → 熄灭
          const phase = (tSec / star.twinkleDur + star.twinklePhase) % 1
          const e = twinkleEnvelope(phase)
          if (e <= 0.004) continue
          // 颜色：白 ↔ 绿，随亮度插值（最亮时绿色，亮起/熄灭过程偏白）
          const r = Math.round(WHITE[0] + (GREEN[0] - WHITE[0]) * e)
          const g = Math.round(WHITE[1] + (GREEN[1] - WHITE[1]) * e)
          const b = Math.round(WHITE[2] + (GREEN[2] - WHITE[2]) * e)
          const alpha = layer.alpha * e
          // 自然飘动：基础漂移 + 缓慢正弦摆动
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
          if (layer.glow > 0) {
            ctx.shadowBlur = layer.glow * (0.4 + 0.6 * e)
            ctx.shadowColor = `rgba(${GREEN[0]},${GREEN[1]},${GREEN[2]},${0.55 * e})`
          } else {
            ctx.shadowBlur = 0
            ctx.shadowColor = 'transparent'
          }
          ctx.beginPath()
          ctx.arc(x, y, star.r, 0, Math.PI * 2)
          ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`
          ctx.fill()
        }
      }
      ctx.shadowBlur = 0

      // 偶尔的流星
      if (!reduced && dt > 0) {
        sinceShooter += dt
        if (sinceShooter >= nextShooterIn && shooters.length < 2) {
          shooters.push(spawnShooter(w, h))
          sinceShooter = 0
          nextShooterIn = rand(6, 13)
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
      if (!isDark()) {
        ctx.clearRect(0, 0, w, h)
        return
      }
      if (reduced) {
        // 减少动态：只画一帧静态星尘（固定时间，不漂移不闪烁）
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
      if (isDark()) start()
      else stop()
    })

    build()
    start()
    window.addEventListener('resize', onResize)
    window.addEventListener('pointermove', onPointer, { passive: true })
    document.addEventListener('visibilitychange', onVisibility)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })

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
