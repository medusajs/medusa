import { Client } from "@medusajs/js-sdk"
import { afterEach, describe, expect, it, vi } from "vitest"
import { isBlockedPasswordRequest } from "../is-blocked-password-request"

describe("blocked password requests", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it.each([
    [403, "", "<html>Access denied</html>", true],
    [403, "Forbidden", "<html>Access denied</html>", true],
    [403, "", JSON.stringify({ message: "Verify your email" }), false],
    [401, "", JSON.stringify({ message: "Invalid credentials" }), false],
    [503, "", "<html>Service unavailable</html>", false],
  ] as const)(
    "handles the SDK error for %s %s: %s",
    async (status, statusText, body, blocked) => {
      vi.stubGlobal(
        "fetch",
        async () => new Response(body, { status, statusText })
      )
      const client = new Client({ baseUrl: "https://example.invalid" })
      const error = await client
        .fetch("/auth/user/emailpass", { method: "POST" })
        .catch((error) => error)

      expect(error).toMatchObject({ status })
      expect(isBlockedPasswordRequest(error)).toBe(blocked)
    }
  )
})
