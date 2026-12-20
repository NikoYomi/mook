// 终端纹路预设：叠加在主题自带背景上的纹理（纯 CSS 实现，任何环境下均可渲染）
// 只有用户上传的图片才会覆盖整个终端背景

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
    name: '无纹路',
    style: {},
  },
  dots: {
    id: 'dots',
    name: '圆点',
    style: {
      backgroundImage: 'radial-gradient(var(--term-tex-dot) 1.2px, transparent 1.6px)',
      backgroundSize: '18px 18px',
    },
  },
  // 电路板：斜向走线 + 焊点，颜色跟随当前主题强调色
  scanlines: {
    id: 'scanlines',
    name: '电路板',
    style: {
      backgroundImage:
        'linear-gradient(115deg, transparent 38%, color-mix(in srgb, var(--color-accent) 16%, transparent) 38%, color-mix(in srgb, var(--color-accent) 16%, transparent) 38.6%, transparent 38.6%), linear-gradient(115deg, transparent 62%, color-mix(in srgb, var(--color-accent) 12%, transparent) 62%, color-mix(in srgb, var(--color-accent) 12%, transparent) 62.6%, transparent 62.6%), radial-gradient(color-mix(in srgb, var(--color-accent) 45%, transparent) 1px, transparent 1.6px)',
      backgroundSize: '100% 100%, 100% 100%, 26px 26px',
    },
  },
  // 星空：多层星点，颜色随白天 / 夜间自动切换
  stars: {
    id: 'stars',
    name: '星空',
    style: {
      backgroundImage:
        'radial-gradient(1px 1px at 20% 30%, var(--term-tex-ink) 50%, transparent 51%), radial-gradient(1px 1px at 70% 60%, var(--term-tex-ink-soft) 50%, transparent 51%), radial-gradient(1.5px 1.5px at 40% 80%, var(--term-tex-ink) 50%, transparent 51%), radial-gradient(1px 1px at 85% 20%, var(--term-tex-ink-soft) 50%, transparent 51%), radial-gradient(1px 1px at 10% 70%, var(--term-tex-ink-soft) 50%, transparent 51%)',
      backgroundSize: '140px 140px, 180px 180px, 220px 220px, 160px 160px, 200px 200px',
    },
  },
  // 深海：自上方斜射的微弱光束
  deepsea: {
    id: 'deepsea',
    name: '深海',
    style: {
      backgroundImage:
        'repeating-linear-gradient(102deg, transparent 0, transparent 46px, var(--term-tex-beam) 46px, var(--term-tex-beam) 54px, transparent 54px, transparent 104px)',
    },
  },
  // 晚霞：细密横向霞光条纹 + 地平线暖橙与上方紫 / 粉霞光（半透明叠色）
  dusk: {
    id: 'dusk',
    name: '晚霞',
    style: {
      backgroundImage:
        'repeating-linear-gradient(180deg, transparent 0, transparent 16px, rgba(251,146,60,0.055) 16px, rgba(251,146,60,0.055) 17px, transparent 17px, transparent 34px, rgba(139,92,246,0.045) 34px, rgba(139,92,246,0.045) 35px, transparent 35px, transparent 52px), radial-gradient(1000px 460px at 50% 118%, rgba(251,146,60,0.16), transparent 64%), radial-gradient(760px 400px at 12% 0%, rgba(139,92,246,0.10), transparent 60%), radial-gradient(700px 380px at 90% 8%, rgba(236,72,153,0.07), transparent 60%)',
    },
  },
  // 霓虹：细密竖向雨丝 + 洋红 / 青色对角光晕
  neon: {
    id: 'neon',
    name: '霓虹',
    style: {
      backgroundImage:
        'repeating-linear-gradient(90deg, var(--term-tex-line) 0, var(--term-tex-line) 1px, transparent 1px, transparent 7px), radial-gradient(760px 440px at 100% 0%, rgba(236,72,153,0.14), transparent 62%), radial-gradient(760px 440px at 0% 100%, rgba(34,211,238,0.12), transparent 62%)',
    },
  },
  // 碳纤：细密斜纹编织质感
  carbon: {
    id: 'carbon',
    name: '碳纤',
    style: {
      backgroundImage:
        'repeating-linear-gradient(45deg, var(--term-tex-carbon-a) 0, var(--term-tex-carbon-a) 2px, transparent 2px, transparent 6px), repeating-linear-gradient(-45deg, var(--term-tex-carbon-b) 0, var(--term-tex-carbon-b) 2px, transparent 2px, transparent 6px), radial-gradient(900px 500px at 50% -20%, var(--term-tex-line), transparent 62%)',
    },
  },
}

// xterm 画布始终透明，由容器 / 主题背景承载底色与纹路
export const XTERM_BG_TRANSPARENT = 'rgba(0, 0, 0, 0)'

// 轮播顺序：无纹路 → 圆点 → 电路板 → 星空 → 深海 → 晚霞 → 霓虹 → 碳纤（若上传了图片 → 图片）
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
