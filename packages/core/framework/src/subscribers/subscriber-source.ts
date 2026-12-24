import { existsSync, readFileSync } from "fs"
import { dirname, isAbsolute, join, relative, sep } from "path"

/**
 * Where a subscriber comes from, for developers to find it: its path in the
 * application, or the name of the package that ships it.
 */
export function getSubscriberSource(
  path: string,
  baseDir?: string
): string | undefined {
  if (baseDir) {
    const fromApp = relative(baseDir, path)
    if (
      !isAbsolute(fromApp) &&
      !fromApp.startsWith("..") &&
      !fromApp.split(sep).includes("node_modules")
    ) {
      return fromApp.split(sep).join("/")
    }
  }

  let dir = dirname(path)
  while (dir !== dirname(dir)) {
    const manifest = join(dir, "package.json")
    if (existsSync(manifest)) {
      try {
        const { name } = JSON.parse(readFileSync(manifest, "utf-8"))
        if (name) {
          return name
        }
      } catch {
        return undefined
      }
    }
    dir = dirname(dir)
  }
  return undefined
}
