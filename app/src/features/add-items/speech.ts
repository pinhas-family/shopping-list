// Minimal SpeechRecognition typing (not in TS DOM lib for all browsers).
export interface RecognitionResultLike { isFinal: boolean; 0: { transcript: string } }
export interface RecognitionEventLike { results: ArrayLike<RecognitionResultLike> }
export interface RecognitionLike {
  lang: string
  interimResults: boolean
  continuous: boolean
  onresult: ((e: RecognitionEventLike) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}
export type RecognitionCtor = new () => RecognitionLike
export function speechCtor(): RecognitionCtor | undefined {
  const w = window as unknown as Record<string, unknown>
  return (w.SpeechRecognition || w.webkitSpeechRecognition) as RecognitionCtor | undefined
}
