type MookLogoProps = {
  className?: string
  title?: string
  /** 是否播放进场动效；静态场景（设置页 / 顶栏）传 false */
  animated?: boolean
}

/** Mook 标志（内联 SVG）：进场时提示符描边、逐字打出 mook、光标持续闪烁。 */
export default function MookLogo({
  className = 'h-24 w-24',
  title = 'Mook',
  animated = true,
}: MookLogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 256 256"
      role="img"
      aria-label={title}
      className={`mook-logo${animated ? '' : ' mook-logo-static'} ${className}`}
    >
      <title>{title}</title>
      <rect
        className="mook-logo-bg"
        x="8"
        y="8"
        width="240"
        height="240"
        rx="56"
        fill="#0d121d"
        stroke="#1f2937"
        strokeWidth="2.5"
      />
      <path
        className="mook-logo-prompt"
        pathLength={1}
        d="M 42 110 L 62 128 L 42 146"
        fill="none"
        stroke="#10b981"
        strokeWidth="9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <text
        className="mook-logo-char mook-logo-m"
        x="76"
        y="142"
        fontFamily="'SF Mono', Menlo, Monaco, Consolas, monospace"
        fontWeight="700"
        fontSize="46"
        fill="#eef2f7"
      >
        m
      </text>
      <text
        className="mook-logo-char mook-logo-o1"
        x="103.7"
        y="142"
        fontFamily="'SF Mono', Menlo, Monaco, Consolas, monospace"
        fontWeight="700"
        fontSize="46"
        fill="#34d399"
      >
        o
      </text>
      <text
        className="mook-logo-char mook-logo-o2"
        x="131.3"
        y="142"
        fontFamily="'SF Mono', Menlo, Monaco, Consolas, monospace"
        fontWeight="700"
        fontSize="46"
        fill="#34d399"
      >
        o
      </text>
      <text
        className="mook-logo-char mook-logo-k"
        x="159.1"
        y="142"
        fontFamily="'SF Mono', Menlo, Monaco, Consolas, monospace"
        fontWeight="700"
        fontSize="46"
        fill="#eef2f7"
      >
        k
      </text>
      <rect
        className="mook-logo-cursor"
        x="202"
        y="109"
        width="12"
        height="36"
        rx="3"
        fill="#34d399"
      />
    </svg>
  )
}
