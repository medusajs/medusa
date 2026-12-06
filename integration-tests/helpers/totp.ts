import { generateTotpCode } from "../../packages/modules/auth/src/utils/totp"

// A TOTP code is accepted once, so enrollment uses the previous time step's
// code (still inside the default window) and leaves the current one for the
// MFA challenge that follows.
export const enrollmentCode = (secret: string) =>
  generateTotpCode({ secret, timestamp: Date.now() - 30_000 })
