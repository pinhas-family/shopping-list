// Offer the just-used password to the browser's own password manager.
// The app never stores the password itself. Browsers without
// PasswordCredential (for example iOS Safari) still use the form's
// autocomplete/name attributes, and a declined prompt is ignored.
export async function offerPasswordToBrowser(
  username: string,
  password: string,
): Promise<boolean> {
  const id = username.trim()
  if (!id || !password) return false
  const PasswordCredentialCtor = (
    globalThis as unknown as {
      PasswordCredential?: new (data: {
        id: string
        password: string
        name: string
      }) => Credential
    }
  ).PasswordCredential
  if (!PasswordCredentialCtor || !navigator.credentials?.store) return false
  try {
    await navigator.credentials.store(
      new PasswordCredentialCtor({ id, password, name: id }),
    )
    return true
  } catch {
    return false
  }
}
