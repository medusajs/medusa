import { isFetchError } from "./is-fetch-error"

// An edge block can return HTML. The SDK falls back to the HTTP reason
// phrase, which is empty over HTTP/2. Keep errors from the API intact.
export const isBlockedPasswordRequest = (error: unknown) =>
  isFetchError(error) &&
  error.status === 403 &&
  !error.code &&
  !error.type &&
  (!error.message || error.message === error.statusText)
