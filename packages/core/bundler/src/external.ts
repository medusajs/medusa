import type { Logger } from "@medusajs/framework/types"
import { createRequire } from "module"
import path from "path"
import { findNamedPackageRoot, readPackageName } from "./packages"

// `name` or `@scope/name`: not a path, a subpath or a pattern
const PACKAGE_NAME = /^(?:@[a-z0-9~-][a-z0-9._~-]*\/)?[a-z0-9~-][a-z0-9._~-]*$/i

/**
 * The packages `bundle.external` names: validated, and resolved from the
 * project as Node would. A package that isn't installed is skipped with a
 * warning.
 */
export function resolveExternalPackages({
  names,
  directory,
  logger,
}: {
  names: string[]
  directory: string
  logger: Pick<Logger, "warn">
}) {
  for (const name of names) {
    if (typeof name !== "string" || !PACKAGE_NAME.test(name)) {
      throw new Error(
        `Invalid entry in bundle.external: ${JSON.stringify(
          name
        )}. Use a package name ("name" or "@scope/name"), not a path or a subpath.`
      )
    }
  }
  const req = createRequire(path.join(directory, "package.json"))
  const installed = new Set<string>()
  const roots = new Set<string>()
  for (const name of names) {
    const root = resolvePackageRoot(req, name)
    if (root) {
      installed.add(name)
      roots.add(root)
    } else {
      logger.warn(
        `bundle.external lists "${name}", which is not installed: skipped.`
      )
    }
  }
  return { names: installed, roots }
}

function resolvePackageRoot(req: NodeRequire, name: string) {
  // Not every package exposes its package.json through `exports`
  try {
    return path.dirname(req.resolve(`${name}/package.json`))
  } catch {}
  try {
    const root = findNamedPackageRoot(req.resolve(name))
    return root && readPackageName(root) === name ? root : undefined
  } catch {
    return undefined
  }
}
