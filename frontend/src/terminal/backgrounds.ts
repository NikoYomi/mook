// 终端背景预设：经典深色 + 三款 CSS 纹理 + 四款新背景（纯 CSS 实现，任何环境下均可渲染）

export type TermBgId =
  | 'classic'
  | 'dots'
  | 'scanlines'
  | 'stars'
  | 'deepsea'
  | 'dusk'
  | 'neon'
  | 'carbon'
  | 'image'

export interface BgPreset {
  id: TermBgId
  name: string
  style: React.CSSProperties
}

export const BACKGROUNDS: Record<string, BgPreset> = {
  classic: {
    id: 'classic',
    name: '经典深色',
    style: { background: '#070d1a' },
  },
  dots: {
    id: 'dots',
    name: '圆点',
    style: {
      backgroundColor: '#070d1a',
      backgroundImage: 'radial-gradient(rgba(148,163,184,0.26) 1.2px, transparent 1.6px)',
      backgroundSize: '18px 18px',
    },
  },
  scanlines: {
    id: 'scanlines',
    name: '电路板',
    style: {
      backgroundColor: '#0b1512',
      backgroundImage:
        'linear-gradient(115deg, transparent 38%, rgba(34,197,94,0.05) 38%, rgba(34,197,94,0.05) 38.6%, transparent 38.6%), linear-gradient(115deg, transparent 62%, rgba(34,197,94,0.04) 62%, rgba(34,197,94,0.04) 62.6%, transparent 62.6%), radial-gradient(rgba(34,197,94,0.22) 1px, transparent 1.6px), radial-gradient(700px 400px at 80% 0%, rgba(56,189,248,0.10), transparent 60%), radial-gradient(600px 360px at 10% 110%, rgba(34,197,94,0.14), transparent 60%)',
      backgroundSize: '100% 100%, 100% 100%, 26px 26px, 100% 100%, 100% 100%',
    },
  },
  stars: {
    id: 'stars',
    name: '星空',
    style: {
      backgroundColor: '#05070f',
      backgroundImage:
        'radial-gradient(1px 1px at 20% 30%, rgba(255,255,255,0.9) 50%, transparent 51%), radial-gradient(1px 1px at 70% 60%, rgba(255,255,255,0.7) 50%, transparent 51%), radial-gradient(1.5px 1.5px at 40% 80%, rgba(226,232,240,0.8) 50%, transparent 51%), radial-gradient(1px 1px at 85% 20%, rgba(255,255,255,0.6) 50%, transparent 51%), radial-gradient(1px 1px at 10% 70%, rgba(226,232,240,0.7) 50%, transparent 51%), radial-gradient(900px 500px at 50% 120%, rgba(56,189,248,0.10), transparent 60%)',
      backgroundSize: '140px 140px, 180px 180px, 220px 220px, 160px 160px, 200px 200px, 100% 100%',
    },
  },
  // 深海：墨蓝渐变 + 自上方斜射的微弱光束
  deepsea: {
    id: 'deepsea',
    name: '深海',
    style: {
      backgroundColor: '#04131c',
      backgroundImage:
        'repeating-linear-gradient(102deg, transparent 0, transparent 46px, rgba(125,211,252,0.045) 46px, rgba(125,211,252,0.045) 54px, transparent 54px, transparent 104px), radial-gradient(1100px 520px at 50% -12%, rgba(56,189,248,0.20), transparent 62%), radial-gradient(800px 420px at 85% 115%, rgba(16,185,129,0.10), transparent 60%), linear-gradient(180deg, #061a26 0%, #04121b 55%, #030c12 100%)',
    },
  },
  // 晚霞：靛蓝夜空过渡到地平线的暖橙余晖
  dusk: {
    id: 'dusk',
    name: '晚霞',
    style: {
      backgroundColor: '#120b1e',
      backgroundImage:
        'radial-gradient(1000px 460px at 50% 118%, rgba(251,146,60,0.30), transparent 64%), radial-gradient(760px 400px at 12% 0%, rgba(139,92,246,0.20), transparent 60%), radial-gradient(700px 380px at 90% 8%, rgba(236,72,153,0.12), transparent 60%), linear-gradient(180deg, #0c0a1c 0%, #1a1027 58%, #251226 100%)',
    },
  },
  // 霓虹：近黑底 + 洋红 / 青色对角光晕与细雨丝
  neon: {
    id: 'neon',
    name: '霓虹',
    style: {
      backgroundColor: '#07060f',
      backgroundImage:
        'repeating-linear-gradient(90deg, rgba(255,255,255,0.028) 0, rgba(255,255,255,0.028) 1px, transparent 1px, transparent 7px), radial-gradient(760px 440px at 100% 0%, rgba(236,72,153,0.18), transparent 62%), radial-gradient(760px 440px at 0% 100%, rgba(34,211,238,0.15), transparent 62%), linear-gradient(180deg, #08070f, #05050b)',
    },
  },
  // 碳纤：深灰底 + 细密斜纹编织质感
  carbon: {
    id: 'carbon',
    name: '碳纤',
    style: {
      backgroundColor: '#0d0f12',
      backgroundImage:
        'repeating-linear-gradient(45deg, rgba(255,255,255,0.032) 0, rgba(255,255,255,0.032) 2px, transparent 2px, transparent 6px), repeating-linear-gradient(-45deg, rgba(255,255,255,0.022) 0, rgba(255,255,255,0.022) 2px, transparent 2px, transparent 6px), radial-gradient(900px 500px at 50% -20%, rgba(148,163,184,0.10), transparent 62%)',
    },
  },
}

// xterm 画布背景：经典用不透明底色，纹理/图片模式完全透明（由容器承载图案，避免蒙层叠暗纹理）
export const XTERM_BG_CLASSIC = '#070d1a'
export const XTERM_BG_TEXTURE = 'rgba(0, 0, 0, 0)'

// 轮播顺序：经典 → 圆点 → 电路板 → 星空 → 深海 → 晚霞 → 霓虹 → 碳纤（若上传了图片 → 图片）
export const CYCLE_ORDER: TermBgId[] = [
  'classic',
  'dots',
  'scanlines',
  'stars',
  'deepsea',
  'dusk',
  'neon',
  'carbon',
]

export function bgStyle(
  id: TermBgId,
  image?: string,
): React.CSSProperties {
  if (id === 'image' && image) {
    return {
      backgroundImage: `url(${image})`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
      backgroundRepeat: 'no-repeat',
    }
  }
  return BACKGROUNDS[id]?.style ?? BACKGROUNDS.classic.style
}
