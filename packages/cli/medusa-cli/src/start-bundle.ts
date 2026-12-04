import { existsSync, openSync, readSync, closeSync } from "fs"

const BUNDLE_FLAGS: Record<string, string[]> = require("../bundle-flags")

/**
 * Whether a file was written by `medusa build --bundle` (reads its first line
 * only).
 */
export function isMedusaBundle(file: string) {
  const marker = "/* @medusajs/medusa bundle */"
  const head = Buffer.alloc(marker.length)
  try {
    const fd = openSync(file, "r")
    try {
      readSync(fd, head, 0, marker.length, 0)
    } finally {
      closeSync(fd)
    }
  } catch {
    // Not a readable file: run the command as usual
    return false
  }
  return head.toString("utf8") === marker
}

/**
 * Whether `medusa start` can hand over to the bundle: it's a bundle written by
 * `medusa build --bundle`, and its launcher supports every flag in `args` (the
 * arguments after the command). `cli.js` makes the same decision before the
 * CLI loads.
 */
export function canStartFromBundle(bundle: string, args: string[]) {
  if (
    args.some(
      (arg) =>
        arg.startsWith("-") && !BUNDLE_FLAGS.start.includes(arg.split("=")[0])
    )
  ) {
    return false
  }
  return existsSync(bundle) && isMedusaBundle(bundle)
}
