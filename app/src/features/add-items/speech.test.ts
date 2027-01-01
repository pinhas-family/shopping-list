import { afterEach, describe, expect, it } from 'vitest'
import { speechCtor } from './speech'

describe('speechCtor', () => {
  afterEach(() => {
    delete (window as unknown as Record<string, unknown>).SpeechRecognition
    delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition
  })

  it('returns the standard constructor when available', () => {
    class FakeRecognition {}
    ;(window as unknown as Record<string, unknown>).SpeechRecognition = FakeRecognition
    expect(speechCtor()).toBe(FakeRecognition)
  })

  it('falls back to the webkit constructor and otherwise undefined', () => {
    class FakeWebkitRecognition {}
    ;(window as unknown as Record<string, unknown>).webkitSpeechRecognition = FakeWebkitRecognition
    expect(speechCtor()).toBe(FakeWebkitRecognition)
    delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition
    expect(speechCtor()).toBeUndefined()
  })
})
