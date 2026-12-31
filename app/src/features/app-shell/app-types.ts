import type { VoiceItem } from '../add-items/voice-split'

export type Screen = 'list' | 'lists' | 'manage'
export type Phase = 'loading' | 'login' | 'no-access' | 'ready'
export type Mode = 'household' | 'legacy' | null

export interface Ctx { uid: string; email: string; hid: string | null; mode: Mode }
export interface HouseholdMember { uid: string; email: string; displayName: string }
export interface VerifyState {
  items: VoiceItem[]
  initial: VoiceItem[]
  title: string
  finish: (entries: VoiceItem[]) => void
  hid: string | null
  uid: string
  mode: Mode
  learnedAtStart: string[]
}
