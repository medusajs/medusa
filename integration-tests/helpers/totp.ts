import { setTimeout } from "timers/promises"
import { generateTotpCode } from "../../packages/modules/auth/src/utils/totp"

const PERIOD_MS = 30_000
const REQUEST_MARGIN_MS = 5_000

// A TOTP code is accepted once, so enrollment uses the previous time step's
// code (still inside the default window) and leaves the current one for the
// MFA challenge that follows. That code expires when the current step ends, so
// wait for the next step when this one is about to.
export const enrollmentCode = async (secret: string) => {
  const remaining = PERIOD_MS - (Date.now() % PERIOD_MS)
  if (remaining < REQUEST_MARGIN_MS) {
    await setTimeout(remaining + 50)
  }

  return generateTotpCode({ secret, timestamp: Date.now() - PERIOD_MS })
}
