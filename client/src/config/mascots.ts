export type MascotState = 'idle' | 'thinking' | 'coding'

export interface MascotAsset {
  state: MascotState
  label: string
  alt: string
  statusText: string
  /** Primary asset — exact path of the artwork already shipped in public/images. */
  src: string
  /** Optional drop-in replacements in public/mascots/ followed by a built-in SVG. */
  fallbacks: string[]
  /** Matched frame background so artwork blends into cream & pastel cards. */
  frameBackground: string
  /** White-background artwork blends cleanly into cream frames with multiply. */
  blend: 'normal' | 'multiply'
  /** Intrinsic aspect ratio used to prevent cropping or stretching. */
  aspect: string
}

/**
 * A friendly inline SVG used only if every image file is unavailable.
 * Keeps the UI intact even before custom artwork is dropped into public/.
 */
export const MASCOT_SVG_FALLBACK =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160">
      <rect width="160" height="160" rx="32" fill="#D3EED9"/>
      <ellipse cx="80" cy="132" rx="48" ry="10" fill="#B9DEC1"/>
      <path d="M44 70 L40 34 L66 52 Z" fill="#FFFDF9" stroke="#5C6B63" stroke-width="4" stroke-linejoin="round"/>
      <path d="M116 70 L120 34 L94 52 Z" fill="#FFFDF9" stroke="#5C6B63" stroke-width="4" stroke-linejoin="round"/>
      <ellipse cx="80" cy="92" rx="43" ry="38" fill="#FFFDF9" stroke="#5C6B63" stroke-width="4"/>
      <circle cx="64" cy="88" r="4" fill="#2F3E40"/>
      <circle cx="96" cy="88" r="4" fill="#2F3E40"/>
      <path d="M74 101 Q80 107 86 101" fill="none" stroke="#E88BAE" stroke-width="3.5" stroke-linecap="round"/>
      <path d="M52 99 L35 96 M52 105 L35 108 M108 99 L125 96 M108 105 L125 108" stroke="#5C6B63" stroke-width="2.5" stroke-linecap="round"/>
      <ellipse cx="80" cy="106" rx="9" ry="6" fill="#F5A9C5"/>
    </svg>`,
  )

export const MASCOTS: Record<MascotState, MascotAsset> = {
  idle: {
    state: 'idle',
    label: 'Idle / Welcome',
    alt: 'Pompom, a white cat sitting at a laptop with a pink bowl',
    statusText: 'Pompom is ready when you are',
    src: '/images/pompom-cat-main.jpg.jpg',
    fallbacks: ['/mascots/cat-idle.png', MASCOT_SVG_FALLBACK],
    frameBackground: '#E4F4EE',
    blend: 'normal',
    aspect: '1 / 1',
  },
  thinking: {
    state: 'thinking',
    label: 'Thinking / Loading',
    alt: 'Pompom, a white cat watching a retro loading computer',
    statusText: 'Pompom is thinking...',
    src: '/images/pompom-cat-working-computer.jpg.jpg',
    fallbacks: ['/mascots/cat-loading.png', MASCOT_SVG_FALLBACK],
    frameBackground: '#FFFDF9',
    blend: 'multiply',
    aspect: '1 / 1',
  },
  coding: {
    state: 'coding',
    label: 'Actively Coding',
    alt: 'Pompom, an orange tabby cat in glasses typing with sparkles',
    statusText: 'Pompom is coding and checking files...',
    src: '/images/pompom-cat-working-orange.jpg.jpg',
    fallbacks: ['/mascots/cat-coding.png', MASCOT_SVG_FALLBACK],
    frameBackground: '#FFF8EE',
    blend: 'multiply',
    aspect: '9 / 14',
  },
}

export function getMascot(state: MascotState): MascotAsset {
  return MASCOTS[state]
}

/** All candidate paths in order, for documentation and drop-in replacements. */
export const MASCOT_DROP_IN_PATHS = {
  idle: '/mascots/cat-idle.png',
  thinking: '/mascots/cat-loading.png',
  coding: '/mascots/cat-coding.png',
} as const
