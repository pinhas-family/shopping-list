// Theme choice and personal customization (Ehud, 2026-12-25).
// The signed-in user's cloud profile is the source of truth, so the
// website and installed PWA share one choice. localStorage is only a
// per-user cache for instant/offline startup; separate browser/PWA
// storage must never be the only copy. A draft is previewed in the theme
// screen and is not saved until the user explicitly saves it.
export type ThemeId = 'blue' | 'green' | 'purple' | 'dark'
export type TextSizeId = 'regular' | 'large' | 'extra'

export interface ThemeSettings {
  preset: ThemeId | 'custom'
  primary: string
  background: string
  textSize: TextSizeId
}

export const THEMES: {
  id: ThemeId; label: string; hint: string; swatch: string
  primary: string; background: string
}[] = [
  { id: 'blue', label: 'כחול', hint: 'הנוכחי', swatch: '#1f6fd0', primary: '#1f6fd0', background: '#f3f7fc' },
  { id: 'green', label: 'ירוק', hint: 'רגוע', swatch: '#147a43', primary: '#147a43', background: '#f2f8f3' },
  { id: 'purple', label: 'סגול', hint: 'רך', swatch: '#6d3fc0', primary: '#6d3fc0', background: '#f6f3fc' },
  { id: 'dark', label: 'כהה', hint: 'קריא', swatch: '#1a2433', primary: '#2f7fd1', background: '#101722' },
]

export const TEXT_SIZES: { id: TextSizeId; label: string; scale: number }[] = [
  { id: 'regular', label: 'רגיל', scale: 1 },
  { id: 'large', label: 'גדול', scale: 1.12 },
  { id: 'extra', label: 'גדול מאוד', scale: 1.25 },
]

export const DEFAULT_THEME_SETTINGS: ThemeSettings = {
  preset: 'blue', primary: '#1f6fd0', background: '#f3f7fc', textSize: 'regular',
}

export const PRIMARY_COLORS = [
  '#1f6fd0', '#147a43', '#6d3fc0', '#c2412d',
  '#0f766e', '#b45309', '#be185d', '#334155',
]
export const BACKGROUND_COLORS = [
  '#f3f7fc', '#f2f8f3', '#f6f3fc', '#fff7ed',
  '#fdf2f8', '#ffffff', '#101722', '#1c1917',
]

const META_COLOR: Record<ThemeId, string> = {
  blue: '#1f6fd0', green: '#147a43', purple: '#6d3fc0', dark: '#101722',
}

/**
 * Colour for the browser chrome (Android address/navigation bars).
 * Presets and custom themes use their primary colour; the dark preset
 * uses its dark background so the bars stay dark and readable.
 */
export function browserThemeColor(settings: ThemeSettings): string {
  const normalized = normalizeThemeSettings(settings) ?? { ...DEFAULT_THEME_SETTINGS }
  return isThemeId(normalized.preset)
    ? META_COLOR[normalized.preset]
    : normalized.primary
}

export function isThemeId(value: unknown): value is ThemeId {
  return value === 'blue' || value === 'green' || value === 'purple' || value === 'dark'
}

function isTextSizeId(value: unknown): value is TextSizeId {
  return value === 'regular' || value === 'large' || value === 'extra'
}

function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
}

export function presetThemeSettings(
  preset: ThemeId,
  textSize: TextSizeId = 'regular',
): ThemeSettings {
  const theme = THEMES.find((t) => t.id === preset) ?? THEMES[0]
  return { preset, primary: theme.primary, background: theme.background, textSize }
}

export function normalizeThemeSettings(value: unknown): ThemeSettings | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Partial<ThemeSettings>
  if (!isHexColor(raw.primary) || !isHexColor(raw.background)) return null
  if (!isTextSizeId(raw.textSize)) return null
  const preset = isThemeId(raw.preset) || raw.preset === 'custom' ? raw.preset : 'custom'
  return {
    preset,
    primary: raw.primary.toLowerCase(),
    background: raw.background.toLowerCase(),
    textSize: raw.textSize,
  }
}

function readSettings(key: string): ThemeSettings | null {
  try {
    const value = localStorage.getItem(key)
    return value ? normalizeThemeSettings(JSON.parse(value)) : null
  } catch { return null }
}

function readLegacyTheme(key: string): ThemeSettings | null {
  try {
    const value = localStorage.getItem(key)
    return isThemeId(value) ? presetThemeSettings(value) : null
  } catch { return null }
}

/** Last settings used on this device, so a refresh does not flash blue first. */
export function loadLastThemeSettings(): ThemeSettings {
  return readSettings('theme-settings:last')
    ?? readLegacyTheme('theme:last')
    ?? { ...DEFAULT_THEME_SETTINGS }
}

/** The signed-in user's cached settings; another user does not inherit them. */
export function loadUserThemeSettings(uid: string): ThemeSettings {
  return readSettings(`theme-settings:${uid}`)
    ?? readLegacyTheme(`theme:${uid}`)
    ?? { ...DEFAULT_THEME_SETTINGS }
}

/** Whether this device has an explicit choice worth migrating to cloud. */
export function hasUserThemeSettings(uid: string): boolean {
  return Boolean(readSettings(`theme-settings:${uid}`)
    ?? readLegacyTheme(`theme:${uid}`))
}

/** Valid theme from users/{uid}; malformed cloud data is ignored. */
export function cloudThemeSettings(userData: unknown): ThemeSettings | null {
  if (!userData || typeof userData !== 'object') return null
  return normalizeThemeSettings(
    (userData as { themeSettings?: unknown }).themeSettings)
}

export function sameThemeSettings(a: ThemeSettings, b: ThemeSettings): boolean {
  return a.preset === b.preset && a.primary === b.primary
    && a.background === b.background && a.textSize === b.textSize
}

export function saveUserThemeSettings(uid: string, settings: ThemeSettings) {
  const normalized = normalizeThemeSettings(settings) ?? { ...DEFAULT_THEME_SETTINGS }
  try {
    localStorage.setItem(`theme-settings:${uid}`, JSON.stringify(normalized))
    localStorage.setItem('theme-settings:last', JSON.stringify(normalized))
    if (isThemeId(normalized.preset)) {
      localStorage.setItem(`theme:${uid}`, normalized.preset)
      localStorage.setItem('theme:last', normalized.preset)
    } else {
      localStorage.removeItem(`theme:${uid}`)
      localStorage.removeItem('theme:last')
    }
  } catch { /* storage unavailable: settings still apply for this session */ }
}

export function resetUserThemeSettings(uid: string): ThemeSettings {
  const settings = { ...DEFAULT_THEME_SETTINGS }
  saveUserThemeSettings(uid, settings)
  return settings
}

export function textScale(textSize: TextSizeId): number {
  return TEXT_SIZES.find((s) => s.id === textSize)?.scale ?? 1
}

type Rgb = [number, number, number]

function hexToRgb(hex: string): Rgb {
  const value = isHexColor(hex) ? hex : DEFAULT_THEME_SETTINGS.primary
  return [
    parseInt(value.slice(1, 3), 16),
    parseInt(value.slice(3, 5), 16),
    parseInt(value.slice(5, 7), 16),
  ]
}

function rgbToHex([r, g, b]: Rgb): string {
  return '#' + [r, g, b]
    .map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0'))
    .join('')
}

function mix(a: string, b: string, amountOfB: number): string {
  const ar = hexToRgb(a)
  const br = hexToRgb(b)
  return rgbToHex(ar.map((v, i) => v + (br[i] - v) * amountOfB) as Rgb)
}

function luminance(hex: string): number {
  const channels = hexToRgb(hex).map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
}

function contrast(a: string, b: string): number {
  const la = luminance(a)
  const lb = luminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

function readablePrimary(primary: string, background: string): string {
  let color = primary
  const target = luminance(background) > 0.35 ? '#000000' : '#ffffff'
  for (let i = 0; i < 24 && contrast(color, background) < 4.5; i += 1) {
    color = mix(color, target, 0.08)
  }
  return color
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/**
 * CSS variables for a custom primary/background pair. Text and surfaces are
 * derived from the background luminance, and the primary is darkened or
 * lightened when needed, so arbitrary color choices stay readable.
 */
export function themeVariables(settings: ThemeSettings): Record<string, string> {
  const background = settings.background
  const darkBackground = luminance(background) <= 0.35
  const text = darkBackground ? '#f2f6fc' : '#152820'
  const primary = readablePrimary(settings.primary, background)
  const surface = darkBackground
    ? mix(background, '#ffffff', 0.09)
    : mix(background, '#ffffff', 0.72)
  const onPrimary = contrast(primary, '#ffffff') >= contrast(primary, '#111827')
    ? '#ffffff'
    : '#111827'

  return {
    '--g': primary,
    '--on-primary': onPrimary,
    '--gl': mix(background, primary, darkBackground ? 0.34 : 0.18),
    '--bg': background,
    '--card': surface,
    '--tx': text,
    '--mu': mix(text, background, 0.3),
    '--ln': mix(background, text, darkBackground ? 0.24 : 0.16),
    '--surface': surface,
    '--surface-soft': mix(background, '#ffffff', darkBackground ? 0.13 : 0.86),
    '--input': mix(background, primary, darkBackground ? 0.1 : 0.06),
    '--soft': mix(background, primary, darkBackground ? 0.28 : 0.14),
    '--softer': mix(background, primary, darkBackground ? 0.18 : 0.08),
    '--bd': mix(background, primary, darkBackground ? 0.58 : 0.42),
    '--shadow': rgba(darkBackground ? '#000000' : primary, darkBackground ? 0.28 : 0.1),
    '--shadow-strong': rgba(darkBackground ? '#000000' : primary, darkBackground ? 0.5 : 0.22),
    '--ring': rgba(primary, 0.28),
    '--glow': rgba(primary, 0.18),
    '--overlay': rgba(darkBackground ? '#000000' : primary, darkBackground ? 0.68 : 0.42),
    '--toast': darkBackground ? mix(background, '#000000', 0.35) : mix(primary, '#000000', 0.45),
    '--toast-link': mix(primary, '#ffffff', 0.62),
    '--text-scale': String(textScale(settings.textSize)),
  }
}

const CUSTOM_VARIABLES = Object.keys(themeVariables(DEFAULT_THEME_SETTINGS))

export function applyThemeSettings(settings: ThemeSettings) {
  const normalized = normalizeThemeSettings(settings) ?? { ...DEFAULT_THEME_SETTINGS }
  const root = document.documentElement
  root.dataset.theme = normalized.preset
  root.dataset.textSize = normalized.textSize

  // Presets keep their hand-tuned CSS variables. Custom colors override
  // them inline; removing the inline values restores a preset cleanly.
  if (normalized.preset === 'custom') {
    for (const [name, value] of Object.entries(themeVariables(normalized))) {
      root.style.setProperty(name, value)
    }
  } else {
    for (const name of CUSTOM_VARIABLES) root.style.removeProperty(name)
    root.style.setProperty('--text-scale', String(textScale(normalized.textSize)))
  }

  // Browser chrome must follow the selected theme, never a stale colour
  // left by another theme/user. Update every theme-color meta (and create
  // one if a shell omitted it), and paint the page canvas behind the app
  // so overscroll/navigation areas match too.
  const chromeColor = browserThemeColor(normalized)
  let metas = document.querySelectorAll('meta[name="theme-color"]')
  if (metas.length === 0) {
    const meta = document.createElement('meta')
    meta.setAttribute('name', 'theme-color')
    document.head.appendChild(meta)
    metas = document.querySelectorAll('meta[name="theme-color"]')
  }
  metas.forEach((meta) => {
    meta.removeAttribute('media')
    meta.setAttribute('content', chromeColor)
  })
  root.style.backgroundColor = normalized.background
  root.style.colorScheme = luminance(normalized.background) <= 0.35 ? 'dark' : 'light'
  if (document.body) document.body.style.backgroundColor = normalized.background
}

export function themeSettingsLabel(settings: ThemeSettings): string {
  const preset = THEMES.find((t) => t.id === settings.preset)?.label ?? 'מותאמת אישית'
  const size = TEXT_SIZES.find((s) => s.id === settings.textSize)?.label ?? 'רגיל'
  return `${preset}, טקסט ${size}`
}
