import type { FormEvent, ReactNode } from 'react'
import { BasketIcon } from '../app-shell/app-header'
import { Toast, type ToastState } from '../../shared/ui/toast'

export function ResetPasswordScreen(props: {
  resetAccount: string
  resetPw1: string
  resetPw2: string
  showResetPw: boolean
  resetMsg: string
  toast: ToastState | null
  onPw1: (v: string) => void
  onPw2: (v: string) => void
  onTogglePw: () => void
  onSubmit: (e: FormEvent) => void
  onBack: () => void
  onCloseToast: () => void
}) {
  return (
    <div className="phone">
      <main className="content">
        <form className="card login-card" onSubmit={props.onSubmit}>
          <h1 style={{ textAlign: 'center', fontSize: 22, margin: 0 }}>הגדרת סיסמה חדשה</h1>
          <p className="sub" dir="auto">{props.resetAccount}</p>
          <input type="hidden" name="username" autoComplete="username" value={props.resetAccount} readOnly />
          <label className="sr-only" htmlFor="resetPw1">סיסמה חדשה</label>
          <div className="pw-wrap">
            <input id="resetPw1" name="new-password" className="text-input" type={props.showResetPw ? 'text' : 'password'}
              autoComplete="new-password" placeholder="סיסמה חדשה (לפחות 6 תווים)" dir="ltr"
              value={props.resetPw1} onChange={(e) => props.onPw1(e.target.value)} />
            <button type="button" className="pw-eye"
              aria-label={props.showResetPw ? 'הסתרת הסיסמה' : 'הצגת הסיסמה'}
              onClick={props.onTogglePw}>{props.showResetPw ? '👁' : '🙈'}</button>
          </div>
          <label className="sr-only" htmlFor="resetPw2">אימות סיסמה</label>
          <input id="resetPw2" name="confirm-new-password" className="text-input" type={props.showResetPw ? 'text' : 'password'}
            autoComplete="new-password" placeholder="אימות סיסמה" dir="ltr"
            value={props.resetPw2} onChange={(e) => props.onPw2(e.target.value)} />
          <div className="error" role="status">{props.resetMsg}</div>
          <button className="primary big" type="submit" disabled={!props.resetAccount}>שמירת סיסמה</button>
          <button type="button" className="link" onClick={props.onBack}>חזרה לכניסה</button>
        </form>
      </main>
      {props.toast && <Toast toast={props.toast} onClose={props.onCloseToast} />}
    </div>
  )
}

export function LoginScreen(props: {
  loginMode: 'password' | 'code'
  username: string
  loginCode: string
  password: string
  showPassword: boolean
  error: string
  loginMsg: string
  busy: boolean
  installDialog: ReactNode
  toast: ToastState | null
  onMode: (mode: 'password' | 'code') => void
  onUsername: (v: string) => void
  onLoginCode: (v: string) => void
  onPassword: (v: string) => void
  onTogglePassword: () => void
  onSubmit: (e: FormEvent) => void
  onForgot: () => void
  onInstall: () => void
  onCloseToast: () => void
}) {
  return (
    <div className="phone">
      <main className="content">
        <form className="card login-card" onSubmit={props.onSubmit}>
          <div className="login-title"><BasketIcon /><h1>רשימת קניות</h1></div>
          <div className="sub">התחברות לבני המשפחה בלבד</div>
          <div className="login-toggle" role="group" aria-label="אופן כניסה">
            <button type="button" aria-pressed={props.loginMode === 'code'}
              className={props.loginMode === 'code' ? 'primary small-btn' : 'ghost-btn small-btn'}
              onClick={() => props.onMode('code')}>כניסה עם קוד</button>
            <button type="button" aria-pressed={props.loginMode === 'password'}
              className={props.loginMode === 'password' ? 'primary small-btn' : 'ghost-btn small-btn'}
              onClick={() => props.onMode('password')}>כניסה עם סיסמה</button>
          </div>
          <label className="sr-only" htmlFor="username">שם כניסה</label>
          <input id="username" name="username" className="text-input" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} dir="ltr"
            placeholder="שם כניסה"
            value={props.username} onChange={(e) => props.onUsername(e.target.value)} required />
          {props.loginMode === 'code' && (
            <>
              <label className="sr-only" htmlFor="loginCode">קוד כניסה</label>
              <input id="loginCode" name="one-time-code" className="text-input code-input" type="text"
                inputMode="numeric" autoComplete="one-time-code" dir="ltr"
                placeholder="קוד בן 8 ספרות" maxLength={9}
                value={props.loginCode}
                onChange={(e) => props.onLoginCode(e.target.value.replace(/[^\d\s]/g, ''))}
                required />
              <div className="sub">קיבלתם קישור מהמנהל בוואטסאפ? השם והקוד כבר ממולאים, רק לוחצים כניסה. בלי סיסמה.</div>
            </>
          )}
          {props.loginMode === 'password' && (<>
            <label className="sr-only" htmlFor="password">סיסמה</label>
            <div className="pw-wrap">
              <input id="password" name="password" className="text-input" type={props.showPassword ? 'text' : 'password'}
                autoComplete="current-password" dir="ltr" placeholder="סיסמה"
                value={props.password} onChange={(e) => props.onPassword(e.target.value)} required />
              <button type="button" className="pw-eye"
                aria-label={props.showPassword ? 'הסתרת הסיסמה' : 'הצגת הסיסמה'}
                onClick={props.onTogglePassword}>
                {props.showPassword ? '👁' : '🙈'}
              </button>
            </div>
          </>)}
          <div className="error" role="alert">{props.error || props.loginMsg}</div>
          <button className="primary big" type="submit" disabled={props.busy}>
            {props.busy ? 'נכנס…' : 'כניסה'}
          </button>
          {props.loginMode === 'password' && (
            <button type="button" className="link" onClick={props.onForgot}>שכחתי סיסמה</button>
          )}
          <button type="button" className="ghost-btn big" onClick={props.onInstall}>
            התקנת האפליקציה בטלפון
          </button>
        </form>
      </main>
      {props.installDialog}
      {props.toast && <Toast toast={props.toast} onClose={props.onCloseToast} />}
    </div>
  )
}

// After a one-time code sign-in, ask to choose a password so the next
// sign-in is username + password, without bothering the admin for a code.
export function ChoosePasswordDialog(props: {
  username: string
  newPassword: string
  again: string
  showFields: boolean
  busy: boolean
  onNewPassword: (v: string) => void
  onAgain: (v: string) => void
  onToggleFields: () => void
  onSkip: () => void
  onSubmit: (e: FormEvent) => void
}) {
  return (
    <div className="overlay">
      <form className="verify card" role="dialog" aria-modal="true"
        aria-labelledby="choosePwTitle" onSubmit={props.onSubmit}>
        <h2 id="choosePwTitle" style={{ textAlign: 'center', margin: 0 }}>בחירת סיסמה</h2>
        <p className="sub" dir="auto">{props.username}</p>
        <input type="hidden" name="username" autoComplete="username" value={props.username} readOnly />
        <p className="sub">נכנסתם עם קוד חד־פעמי. בחרו סיסמה, ובפעם הבאה תיכנסו עם שם הכניסה והסיסמה, בלי לבקש קוד מהמנהל.</p>
        <label className="field-label" htmlFor="choosePwNew">סיסמה חדשה (לפחות 6 תווים)</label>
        <div className="pw-wrap">
          <input id="choosePwNew" name="new-password" className="text-input" type={props.showFields ? 'text' : 'password'} dir="ltr"
            autoComplete="new-password" minLength={6} maxLength={128} value={props.newPassword}
            onChange={(e) => props.onNewPassword(e.target.value)} required />
          <button type="button" className="pw-eye"
            aria-label={props.showFields ? 'הסתרת הסיסמה' : 'הצגת הסיסמה'}
            onClick={props.onToggleFields}>{props.showFields ? '👁' : '🙈'}</button>
        </div>
        <label className="field-label" htmlFor="choosePwAgain">אימות סיסמה חדשה</label>
        <input id="choosePwAgain" name="confirm-new-password" className="text-input" type={props.showFields ? 'text' : 'password'} dir="ltr"
          autoComplete="new-password" minLength={6} maxLength={128} value={props.again}
          onChange={(e) => props.onAgain(e.target.value)} required />
        <div className="verify-actions">
          <button type="button" className="ghost-btn" onClick={props.onSkip}>אחר כך</button>
          <button type="submit" className="primary" disabled={props.busy}>שמירת סיסמה</button>
        </div>
      </form>
    </div>
  )
}
