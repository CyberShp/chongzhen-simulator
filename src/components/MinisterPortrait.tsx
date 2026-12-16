import { getMinisterPortraitSpec } from '../data/ministerPortraits'
import type { MinisterStatus } from '../engine/types'

interface MinisterPortraitProps {
  ministerId: string
  name: string
  size?: 'sm' | 'md' | 'lg'
  status?: MinisterStatus
  className?: string
}

const SIZE_PX: Record<'sm' | 'md' | 'lg', number> = {
  sm: 34,
  md: 46,
  lg: 60,
}

export function MinisterPortrait({
  ministerId,
  name,
  size = 'md',
  status,
  className = '',
}: MinisterPortraitProps) {
  const spec = getMinisterPortraitSpec(ministerId)
  const px = SIZE_PX[size]
  const isFallen = status === 'executed' || status === 'dead' || status === 'defected'
  const hairColor = spec.ageTone === 'elder' ? '#b8b4aa' : '#231f1e'

  return (
    <div
      className={`minister-portrait size-${size} ${isFallen ? 'fallen' : ''} ${className}`}
      style={{ width: `${px}px`, height: `${px}px` }}
      title={name}
      aria-label={`${name}肖像`}
    >
      <svg viewBox="0 0 64 64" width={px} height={px} aria-hidden="true">
        <defs>
          <radialGradient id={`bg_${ministerId}`} cx="50%" cy="38%" r="68%">
            <stop offset="0%" stopColor={spec.backdropTint} stopOpacity="0.88" />
            <stop offset="100%" stopColor="#120e0c" stopOpacity="1" />
          </radialGradient>
        </defs>

        {/* Xuan-paper / dark-lacquer backdrop with subtle ink-wash halo */}
        <rect x="0" y="0" width="64" height="64" rx="6" fill={`url(#bg_${ministerId})`} />
        <circle cx="32" cy="27" r="21" fill="rgba(232, 200, 142, 0.08)" />

        {/* Subtle Ming seal stamp in upper-right corner */}
        <rect
          x="48"
          y="4"
          width="12"
          height="12"
          rx="2"
          fill="rgba(164, 38, 30, 0.78)"
          stroke="rgba(238, 178, 140, 0.45)"
          strokeWidth="0.7"
        />
        <text
          x="54"
          y="12.5"
          textAnchor="middle"
          fontSize="7.5"
          fontWeight="700"
          fill="#fcecd6"
          fontFamily="serif"
        >
          {spec.sealChar}
        </text>

        {/* Shoulders & Ming official robe / armor */}
        <path
          d="M 8 64 Q 10 47 22 44 L 42 44 Q 54 47 56 64 Z"
          fill={spec.robeColor}
          stroke={spec.robeTrim}
          strokeWidth="1.2"
        />
        {/* Ming cross-collar (交领右衽) */}
        <path
          d="M 24 44 L 33 56 L 40 44"
          fill="none"
          stroke={spec.robeTrim}
          strokeWidth="2.2"
          strokeLinecap="round"
        />

        {/* Chest Rank Badge (补子 / 甲片) */}
        {spec.badgeStyle === 'armor' ? (
          <g stroke={spec.robeTrim} strokeWidth="0.9" fill="rgba(220, 185, 112, 0.22)">
            <rect x="25" y="51" width="14" height="10" rx="1.5" />
            <line x1="25" y1="56" x2="39" y2="56" />
            <line x1="32" y1="51" x2="32" y2="61" />
          </g>
        ) : (
          <rect
            x="26"
            y="52"
            width="12"
            height="9"
            rx="1"
            fill="rgba(229, 188, 105, 0.2)"
            stroke={spec.robeTrim}
            strokeWidth="0.9"
          />
        )}

        {/* Neck */}
        <rect x="28" y="38" width="8" height="8" rx="3" fill={spec.skinTone} />

        {/* Ears */}
        <ellipse cx="21" cy="30" rx="2.4" ry="3.8" fill={spec.skinTone} />
        <ellipse cx="43" cy="30" rx="2.4" ry="3.8" fill={spec.skinTone} />

        {/* Head / Face */}
        <path
          d="M 22 25 Q 22 17 32 17 Q 42 17 42 25 L 41.5 33 Q 41 41 32 42.5 Q 23 41 22.5 33 Z"
          fill={spec.skinTone}
          stroke="rgba(68, 42, 26, 0.35)"
          strokeWidth="0.8"
        />

        {/* Eyebrows by expression */}
        {spec.expression === 'fierce' || spec.expression === 'stern' ? (
          <g stroke={hairColor} strokeWidth="1.6" strokeLinecap="round">
            <line x1="24.5" y1="26" x2="29.5" y2="27.4" />
            <line x1="39.5" y1="26" x2="34.5" y2="27.4" />
          </g>
        ) : spec.expression === 'scheming' ? (
          <g stroke={hairColor} strokeWidth="1.35" strokeLinecap="round" fill="none">
            <path d="M 24.5 27 Q 27 25.2 29.8 26.8" />
            <path d="M 34.2 26.8 Q 37 25.2 39.5 27" />
          </g>
        ) : spec.expression === 'weary' ? (
          <g stroke={hairColor} strokeWidth="1.35" strokeLinecap="round">
            <line x1="24.5" y1="27.5" x2="29.5" y2="26.2" />
            <line x1="34.5" y1="26.2" x2="39.5" y2="27.5" />
          </g>
        ) : (
          <g stroke={hairColor} strokeWidth="1.4" strokeLinecap="round">
            <line x1="24.8" y1="26.6" x2="29.5" y2="26.6" />
            <line x1="34.5" y1="26.6" x2="39.2" y2="26.6" />
          </g>
        )}

        {/* Eyes */}
        <g fill="#211815">
          <ellipse cx="27.4" cy="29.5" rx="1.5" ry={spec.expression === 'scheming' ? 0.85 : 1.15} />
          <ellipse cx="36.6" cy="29.5" rx="1.5" ry={spec.expression === 'scheming' ? 0.85 : 1.15} />
        </g>

        {/* Subtle nose & mouth */}
        <path d="M 32 29.5 L 31.3 33.4 L 32.8 33.7" fill="none" stroke="rgba(96, 62, 42, 0.55)" strokeWidth="0.9" />
        <path
          d={
            spec.expression === 'scheming'
              ? 'M 29 36.8 Q 32 37.9 35.5 36.2'
              : spec.expression === 'fierce' || spec.expression === 'stern'
                ? 'M 29 37.3 Q 32 36.4 35 37.3'
                : 'M 29.2 37 Q 32 37.4 34.8 37'
          }
          fill="none"
          stroke="#6b3e30"
          strokeWidth="1.05"
          strokeLinecap="round"
        />

        {/* Beard / Mustache */}
        {spec.beard === 'long_white' && (
          <path
            d="M 27 36 Q 32 35 37 36 Q 37.5 46 32 51 Q 26.5 46 27 36 Z"
            fill="#ccc8be"
            opacity="0.92"
          />
        )}
        {spec.beard === 'long_black' && (
          <path
            d="M 27.5 36 Q 32 35.2 36.5 36 Q 36.5 45 32 49.5 Q 27.5 45 27.5 36 Z"
            fill="#24201f"
            opacity="0.9"
          />
        )}
        {spec.beard === 'full_general' && (
          <path
            d="M 23.2 34.5 Q 24 43 32 46 Q 40 43 40.8 34.5 Q 37 39 32 39 Q 27 39 23.2 34.5 Z"
            fill={hairColor}
            opacity="0.88"
          />
        )}
        {spec.beard === 'goatee' && (
          <g fill={hairColor}>
            <path d="M 28.5 35.6 Q 32 34.8 35.5 35.6 L 34.8 36.5 Q 32 36 29.2 36.5 Z" />
            <path d="M 30 39.2 L 34 39.2 L 32 45 Z" />
          </g>
        )}
        {spec.beard === 'thin_mustache' && (
          <path
            d="M 26.8 36.4 Q 30 35 32 35.6 Q 34 35 37.2 36.4"
            fill="none"
            stroke={hairColor}
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        )}
        {spec.beard === 'stubble' && (
          <path
            d="M 25.5 37.5 Q 32 43.2 38.5 37.5"
            fill="none"
            stroke="rgba(40, 32, 28, 0.35)"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        )}

        {/* Ming Hats / Helmets */}
        {(spec.hat === 'wusha_tall' || spec.hat === 'wusha_wide') && (
          <g>
            {/* Wusha wings (展脚幞头 / 乌纱帽双翅) */}
            <rect
              x={spec.hat === 'wusha_wide' ? '7' : '10'}
              y="18.5"
              width={spec.hat === 'wusha_wide' ? '50' : '44'}
              height="3.2"
              rx="1.6"
              fill="#191618"
              stroke="#5b5046"
              strokeWidth="0.6"
            />
            <path
              d="M 20 22 L 22 11 Q 32 8 42 11 L 44 22 Z"
              fill="#1a1719"
              stroke="#6c5f50"
              strokeWidth="0.8"
            />
            <line x1="21" y1="20.5" x2="43" y2="20.5" stroke={spec.robeTrim} strokeWidth="1.1" />
          </g>
        )}

        {spec.hat === 'helmet_plume' && (
          <g>
            {/* Red Ming warrior plume */}
            <path d="M 32 4 Q 37 8 34 13 Q 30 13 30 8 Z" fill="#c9382b" />
            <path
              d="M 18 23 Q 20 11 32 10 Q 44 11 46 23 L 43 24 Q 32 20 21 24 Z"
              fill="#50565d"
              stroke="#d9b566"
              strokeWidth="1.1"
            />
            <line x1="32" y1="10" x2="32" y2="21" stroke="#e4c274" strokeWidth="1.2" />
          </g>
        )}

        {spec.hat === 'helmet_iron' && (
          <g>
            <path
              d="M 14 23 L 32 11 L 50 23 Q 32 20 14 23 Z"
              fill="#42494f"
              stroke="#c9a865"
              strokeWidth="1.1"
            />
            <circle cx="32" cy="11" r="2.2" fill="#c83c2e" />
          </g>
        )}

        {spec.hat === 'eunuch_cap' && (
          <g>
            <path
              d="M 19 22 Q 21 12 32 11.5 Q 43 12 45 22 Z"
              fill="#1f1b20"
              stroke={spec.robeTrim}
              strokeWidth="0.9"
            />
            <circle cx="32" cy="16.5" r="2.1" fill={spec.robeTrim} />
          </g>
        )}

        {spec.hat === 'noble_crown' && (
          <g>
            <path
              d="M 20 22 L 22 12 L 27 14 L 32 10 L 37 14 L 42 12 L 44 22 Z"
              fill="#8f6525"
              stroke="#f2cd7c"
              strokeWidth="1"
            />
            <circle cx="32" cy="16" r="2" fill="#d43f31" />
          </g>
        )}

        {spec.hat === 'scholar_jin' && (
          <g>
            <path
              d="M 20 22 Q 21 11 32 11 Q 43 11 44 22 Z"
              fill="#2c3e44"
              stroke="#a8b4a6"
              strokeWidth="0.85"
            />
            <path d="M 21 19.5 Q 32 17.5 43 19.5" fill="none" stroke="#c8b07e" strokeWidth="1" />
          </g>
        )}
      </svg>

      {isFallen && (
        <span className="portrait-status-tag">
          {status === 'executed' ? '诛' : status === 'defected' ? '降' : '殁'}
        </span>
      )}
    </div>
  )
}
