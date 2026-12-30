/**
 * Rebuilds an `Error` instance from an error serialized with `serializeError`,
 * keeping its properties, such as `name`, `stack`, `type`, and `code`.
 */
export function deserializeError(error: any): Error {
  if (error instanceof Error) {
    return error
  }

  return Object.assign(new Error(error.message), error)
}
