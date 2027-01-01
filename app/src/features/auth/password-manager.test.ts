import { afterEach, describe, expect, it, vi } from 'vitest'
import { offerPasswordToBrowser } from './password-manager'

const originalCredentials = navigator.credentials

afterEach(() => {
  Object.defineProperty(navigator, 'credentials', {
    configurable: true,
    value: originalCredentials,
  })
  delete (globalThis as { PasswordCredential?: unknown }).PasswordCredential
})

describe('browser password manager offer', () => {
  it('stores only through the browser credential manager after success', async () => {
    const store = vi.fn(async (_cred: unknown) => null)
    class FakePasswordCredential {
      constructor(public data: unknown) {}
    }
    ;(globalThis as { PasswordCredential?: unknown }).PasswordCredential =
      FakePasswordCredential
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: { store },
    })

    await expect(offerPasswordToBrowser(' talmor.pinhas ', 'secret1'))
      .resolves.toBe(true)
    expect(store).toHaveBeenCalledTimes(1)
    expect(store.mock.calls[0][0]).toBeInstanceOf(FakePasswordCredential)
    expect((store.mock.calls[0][0] as unknown as FakePasswordCredential).data).toEqual({
      id: 'talmor.pinhas',
      password: 'secret1',
      name: 'talmor.pinhas',
    })
  })

  it('does nothing when the browser has no PasswordCredential', async () => {
    const store = vi.fn(async (_cred: unknown) => null)
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: { store },
    })

    await expect(offerPasswordToBrowser('talmor.pinhas', 'secret1'))
      .resolves.toBe(false)
    expect(store).not.toHaveBeenCalled()
  })

  it('a declined browser prompt does not fail sign-in', async () => {
    class FakePasswordCredential {
      constructor(public data: unknown) {}
    }
    ;(globalThis as { PasswordCredential?: unknown }).PasswordCredential =
      FakePasswordCredential
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: { store: vi.fn(async () => { throw new Error('declined') }) },
    })

    await expect(offerPasswordToBrowser('talmor.pinhas', 'secret1'))
      .resolves.toBe(false)
  })
})
