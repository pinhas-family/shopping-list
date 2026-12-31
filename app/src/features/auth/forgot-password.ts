import { resolveLoginEmail } from '../../shared/model'

// Forgot-password only works for a real mailbox. Family usernames
// (first.family) map to an internal first@family.shoppinglist account
// address that receives no mail, so sending a reset link there would
// silently go nowhere while the screen claims a link was sent.
export type ForgotPasswordPlan =
  | { kind: 'send'; email: string }
  | { kind: 'fake-username' }
  | { kind: 'invalid' }

export function forgotPasswordPlan(input: string): ForgotPasswordPlan {
  const email = resolveLoginEmail(input)
  if (!email) return { kind: 'invalid' }
  if (email.endsWith('.shoppinglist')) return { kind: 'fake-username' }
  return { kind: 'send', email }
}

export const FAKE_USERNAME_RESET_MSG =
  'אם הוספתם אימייל אמיתי באזור האישי, נשלח אליו קישור לאיפוס. אם לא, בקשו קוד כניסה מהמנהל.'
