import type { Logger } from "@medusajs/framework/types"
import { createRequire } from "module"
import path from "path"
import { findNamedPackageRoot, readPackageName } from "./packages"

// `name` or `@scope/name`: not a path, a subpath or a pattern
const PACKAGE_NAME = /^(?:@[a-z0-9~-][a-z0-9._~-]*\/)?[a-z0-9~-][a-z0-9._~-]*$/i

/**
 * The packages `bundle.external` names: validated, and resolved from the
 * project as Node would. Every name is kept, so each installed copy the bundle
 * meets stays out of it: a package the project doesn't depend on directly
 * (`pg` under pnpm, which only Medusa's packages can resolve) has no root here
 * and is found through the files that import it.
 */
export function resolveExternalPackages({
  names,
  directory,
}: {
  names: string[]
  directory: string
}) {
  for (const name of names) {
    if (typeof name !== "string" || !PACKAGE_NAME.test(name)) {
      throw new Error(
        `Invalid entry in bundle.external or MEDUSA_BUILD_BUNDLE_EXTERNAL: ${JSON.stringify(
          name
        )}. Use a package name ("name" or "@scope/name"), not a path or a subpath.`
      )
    }
  }
  const req = createRequire(path.join(directory, "package.json"))
  const roots = new Set<string>()
  const notInProject = new Set<string>()
  for (const name of names) {
    const root = resolvePackageRoot(req, name)
    if (root) {
      roots.add(root)
    } else {
      notInProject.add(name)
    }
  }
  return { names: new Set(names), roots, notInProject }
}

/**
 * Warns about the packages `bundle.external` names that the project can't
 * resolve and that no bundled file imports: nothing is left out for them.
 */
export function warnMissingExternalPackages({
  notInProject,
  vendorRoots,
  logger,
}: {
  notInProject: ReadonlySet<string>
  vendorRoots: ReadonlySet<string>
  logger: Pick<Logger, "warn">
}) {
  const found = new Set([...vendorRoots].map((root) => readPackageName(root)))
  for (const name of notInProject) {
    if (!found.has(name)) {
      logger.warn(
        `bundle.external lists "${name}", which is not installed in the project or imported by anything bundled: skipped.`
      )
    }
  }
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
