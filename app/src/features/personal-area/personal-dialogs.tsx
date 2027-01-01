import type { CSSProperties, FormEvent } from 'react'
import { PopupHead } from '../../shared/ui/dialog'
import {
  BACKGROUND_COLORS, PRIMARY_COLORS, TEXT_SIZES, THEMES,
  presetThemeSettings, themeSettingsLabel, themeVariables,
  type ThemeSettings,
} from './theme'

export function SelfPasswordDialog(props: {
  email: string
  username: string
  current: string
  newPassword: string
  again: string
  showFields: boolean
  busy: boolean
  onCurrent: (v: string) => void
  onNewPassword: (v: string) => void
  onAgain: (v: string) => void
  onToggleFields: () => void
  onClose: () => void
  onSubmit: (e: FormEvent) => void
}) {
  return (
    <div className="overlay" onClick={props.onClose}>
      <form className="verify card" role="dialog" aria-modal="true"
        aria-labelledby="selfPwTitle" onClick={(e) => e.stopPropagation()}
        onSubmit={props.onSubmit}>
        <PopupHead id="selfPwTitle" title="שינוי הסיסמה שלי" onClose={props.onClose} />
        <p className="sub" dir="auto">{props.email}</p>
        <input type="hidden" name="username" autoComplete="username" value={props.username} readOnly />
        <p className="sub">סיסמה היא גיבוי בלבד, אפשר להמשיך להיכנס בקוד. נכנסתם בקוד ואין לכם סיסמה? השאירו את הסיסמה הנוכחית ריקה וקבעו חדשה.</p>
        <label className="field-label" htmlFor="pwCurrent">סיסמה נוכחית</label>
        <div className="pw-wrap">
          <input id="pwCurrent" name="current-password" className="text-input" type={props.showFields ? 'text' : 'password'} dir="ltr"
            autoComplete="current-password" value={props.current}
            placeholder="ריק אם נכנסתם בקוד"
            onChange={(e) => props.onCurrent(e.target.value)} />
          <button type="button" className="pw-eye"
            aria-label={props.showFields ? 'הסתרת הסיסמה' : 'הצגת הסיסמה'}
            onClick={props.onToggleFields}>{props.showFields ? '👁' : '🙈'}</button>
        </div>
        <label className="field-label" htmlFor="pwNew">סיסמה חדשה (לפחות 6 תווים)</label>
        <input id="pwNew" name="new-password" className="text-input" type={props.showFields ? 'text' : 'password'} dir="ltr"
          autoComplete="new-password" minLength={6} maxLength={128} value={props.newPassword}
          onChange={(e) => props.onNewPassword(e.target.value)} required />
        <label className="field-label" htmlFor="pwAgain">אימות סיסמה חדשה</label>
        <input id="pwAgain" name="confirm-new-password" className="text-input" type={props.showFields ? 'text' : 'password'} dir="ltr"
          autoComplete="new-password" minLength={6} maxLength={128} value={props.again}
          onChange={(e) => props.onAgain(e.target.value)} required />
        <button type="button" className="link"
          onClick={props.onToggleFields}>
          {props.showFields ? 'הסתרת הסיסמאות' : 'הצגת הסיסמאות'}
        </button>
        <div className="verify-actions">
          <button type="button" className="ghost-btn" onClick={props.onClose}>ביטול</button>
          <button type="submit" className="primary" disabled={props.busy}>שמירת סיסמה חדשה</button>
        </div>
      </form>
    </div>
  )
}

export function PersonalDialog(props: {
  myName: string
  myUsername: string
  myDisplayName: string
  householdName: string
  themeSettings: ThemeSettings
  onClose: () => void
  onTheme: () => void
  onName: () => void
  onPassword: () => void
  onRecoveryEmail: () => void
  recoveryEmailLabel: string
  onInstall: () => void
  onSignOut: () => void
}) {
  return (
    <div className="overlay" onClick={props.onClose}>
      <div className="verify card personal-popup" role="dialog" aria-modal="true"
        aria-labelledby="personalTitle" onClick={(e) => e.stopPropagation()}>
        <PopupHead id="personalTitle" title="האזור האישי שלי"
          onClose={props.onClose} />
        <div className="personal-who">
          <span className="personal-avatar big" aria-hidden="true">
            {(props.myName || '?').trim().charAt(0)}
          </span>
          <span className="personal-who-text">
            <span className="personal-who-label">מחובר עכשיו</span>
            <strong className="personal-who-name">{props.myName}</strong>
            <span className="personal-who-sub">
              שם כניסה: <span dir="ltr">{props.myUsername}</span>
            </span>
            <span className="personal-who-sub">
              משק הבית שלי: {props.householdName || 'עדיין אין משק בית'}
            </span>
          </span>
        </div>
        <div className="personal-actions">
          <button type="button" className="theme-open-btn" onClick={props.onTheme}>
            <span>ערכת נושא</span>
            <span className="theme-open-sub">{themeSettingsLabel(props.themeSettings)}</span>
          </button>
          <button type="button" onClick={props.onName}>
            השם שלי{props.myDisplayName ? `: ${props.myDisplayName}` : ''}
          </button>
          <button type="button" onClick={props.onPassword}>
            שינוי הסיסמה שלי
          </button>
          <button type="button" onClick={props.onRecoveryEmail}>
            אימייל אמיתי לאיפוס{props.recoveryEmailLabel ? `: ${props.recoveryEmailLabel}` : ' (רשותי)'}
          </button>
          <button type="button" onClick={props.onInstall}>
            התקנת האפליקציה בטלפון
          </button>
          <button type="button" className="danger" onClick={props.onSignOut}>
            יציאה
          </button>
        </div>
      </div>
    </div>
  )
}

export function ThemeDialog(props: {
  draft: ThemeSettings
  myName: string
  onDraft: (settings: ThemeSettings) => void
  onClose: () => void
  onReset: () => void
  onSave: () => void
}) {
  return (
    <div className="overlay" onClick={props.onClose}>
      <div className="verify card theme-popup" role="dialog" aria-modal="true"
        aria-labelledby="themeScreenTitle" onClick={(e) => e.stopPropagation()}>
        <PopupHead id="themeScreenTitle" title="ערכת נושא"
          onClose={props.onClose} />
        <p className="theme-screen-intro">
          בחרו ערכה מוכנה או התאימו לעצמכם. הבחירה נשמרת בשבילכם במכשיר הזה.
        </p>

        <section className="theme-section" aria-labelledby="themePresetsTitle">
          <h4 id="themePresetsTitle">ערכות מוכנות</h4>
          <div className="theme-options">
            {THEMES.map((t) => (
              <button key={t.id} type="button" className="theme-option"
                aria-pressed={props.draft.preset === t.id}
                aria-label={`ערכת נושא ${t.label}`}
                onClick={() => props.onDraft(
                  presetThemeSettings(t.id, props.draft.textSize))}>
                <span className="theme-swatch" aria-hidden="true"
                  style={{ background: t.swatch }} />
                <span className="theme-option-text">
                  <span className="theme-option-label">{t.label}</span>
                  <span className="theme-option-hint">{t.hint}</span>
                </span>
                {props.draft.preset === t.id &&
                  <span className="theme-chosen">נבחרה ✓</span>}
              </button>
            ))}
          </div>
        </section>

        <section className="theme-section" aria-labelledby="themeCustomTitle">
          <h4 id="themeCustomTitle">התאמה אישית</h4>

          <div className="theme-color-row">
            <span className="theme-color-label" id="primaryColorLabel">צבע ראשי</span>
            <div className="theme-swatches" role="group" aria-labelledby="primaryColorLabel">
              {PRIMARY_COLORS.map((color) => (
                <button key={color} type="button" className="theme-color-swatch"
                  aria-label={`צבע ראשי ${color}`}
                  aria-pressed={props.draft.primary === color}
                  style={{ background: color }}
                  onClick={() => props.onDraft({
                    ...props.draft, preset: 'custom', primary: color,
                  })} />
              ))}
              <label className="theme-color-input-wrap">
                <span>צבע אחר</span>
                <input type="color" aria-label="בחירת צבע ראשי מותאם"
                  value={props.draft.primary}
                  onChange={(e) => props.onDraft({
                    ...props.draft, preset: 'custom', primary: e.target.value,
                  })} />
              </label>
            </div>
          </div>

          <div className="theme-color-row">
            <span className="theme-color-label" id="backgroundColorLabel">צבע רקע</span>
            <div className="theme-swatches" role="group" aria-labelledby="backgroundColorLabel">
              {BACKGROUND_COLORS.map((color) => (
                <button key={color} type="button" className="theme-color-swatch"
                  aria-label={`צבע רקע ${color}`}
                  aria-pressed={props.draft.background === color}
                  style={{ background: color }}
                  onClick={() => props.onDraft({
                    ...props.draft, preset: 'custom', background: color,
                  })} />
              ))}
              <label className="theme-color-input-wrap">
                <span>צבע אחר</span>
                <input type="color" aria-label="בחירת צבע רקע מותאם"
                  value={props.draft.background}
                  onChange={(e) => props.onDraft({
                    ...props.draft, preset: 'custom', background: e.target.value,
                  })} />
              </label>
            </div>
          </div>

          <div className="theme-color-row">
            <span className="theme-color-label" id="textSizeLabel">גודל טקסט</span>
            <div className="theme-text-sizes" role="group" aria-labelledby="textSizeLabel">
              {TEXT_SIZES.map((size) => (
                <button key={size.id} type="button"
                  aria-label={`גודל טקסט ${size.label}`}
                  aria-pressed={props.draft.textSize === size.id}
                  onClick={() => props.onDraft({ ...props.draft, textSize: size.id })}>
                  {size.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="theme-section" aria-labelledby="themePreviewTitle">
          <h4 id="themePreviewTitle">תצוגה חיה</h4>
          <div className="theme-preview" data-testid="theme-preview"
            style={themeVariables(props.draft) as CSSProperties}>
            <div className="theme-preview-item">
              <span className="theme-preview-check" aria-hidden="true" />
              <span className="theme-preview-item-text">
                <strong>חלב</strong>
                <span>נוסף על ידי {props.myName}</span>
              </span>
              <span className="theme-preview-qty">×2</span>
            </div>
            <button type="button" className="theme-preview-button">
              הוספה לרשימה
            </button>
          </div>
        </section>

        <button type="button" className="ghost-btn big theme-reset"
          onClick={props.onReset}>
          חזרה לכחול הרגיל
        </button>
        <div className="verify-actions">
          <button type="button" className="ghost-btn"
            onClick={props.onClose}>ביטול</button>
          <button type="button" className="primary" onClick={props.onSave}>
            שמירת ערכת נושא
          </button>
        </div>
      </div>
    </div>
  )
}

export function DisplayNameDialog(props: {
  value: string
  busy: boolean
  onValue: (v: string) => void
  onClose: () => void
  onSubmit: (e: FormEvent) => void
}) {
  return (
    <div className="overlay" onClick={props.onClose}>
      <form className="verify card" role="dialog" aria-modal="true"
        aria-labelledby="myNameTitle" onClick={(e) => e.stopPropagation()}
        onSubmit={props.onSubmit}>
        <PopupHead id="myNameTitle" title="השם שלי באפליקציה" onClose={props.onClose} />
        <p className="sub">זה השם שיראו ליד פריטים שהוספתם. שם הכניסה לא משתנה.</p>
        <label className="field-label" htmlFor="displayName">שם תצוגה</label>
        <input id="displayName" className="text-input" autoComplete="name"
          placeholder="למשל: אהוד" maxLength={30}
          value={props.value} onChange={(e) => props.onValue(e.target.value)} required />
        <div className="verify-actions">
          <button type="button" className="ghost-btn" onClick={props.onClose}>ביטול</button>
          <button type="submit" className="primary" disabled={props.busy}>שמירת שם</button>
        </div>
      </form>
    </div>
  )
}

export function RecoveryEmailDialog(props: {
  value: string
  busy: boolean
  currentEmail: string
  onValue: (v: string) => void
  onClose: () => void
  onSubmit: (e: FormEvent) => void
}) {
  const hasReal = props.currentEmail.includes('@') &&
    !props.currentEmail.endsWith('.shoppinglist')
  return (
    <div className="overlay" onClick={props.onClose}>
      <form className="verify card" role="dialog" aria-modal="true"
        aria-labelledby="recoveryEmailTitle" onClick={(e) => e.stopPropagation()}
        onSubmit={props.onSubmit}>
        <PopupHead id="recoveryEmailTitle" title="אימייל אמיתי לאיפוס" onClose={props.onClose} />
        {hasReal ? (
          <p className="sub">האימייל האמיתי שלכם: <span dir="ltr">{props.currentEmail}</span>.
            בשכחתי סיסמה יישלח אליו קישור לאיפוס.</p>
        ) : (
          <p className="sub">רשותי בלבד. אם תוסיפו אימייל אמיתי ותאמתו אותו,
            תוכלו לאפס סיסמה לבד בלי מנהל. בלי אימייל, מבקשים קוד כניסה מהמנהל כמו היום.
            שם הכניסה שלכם נשאר ועובד.</p>
        )}
        <label className="field-label" htmlFor="recoveryEmail">אימייל אמיתי</label>
        <input id="recoveryEmail" className="text-input" type="email" dir="ltr"
          autoComplete="email" placeholder="name@example.com"
          value={props.value} onChange={(e) => props.onValue(e.target.value)} required />
        <div className="verify-actions">
          <button type="button" className="ghost-btn" onClick={props.onClose}>ביטול</button>
          <button type="submit" className="primary" disabled={props.busy}>שליחת אימות</button>
        </div>
      </form>
    </div>
  )
}
