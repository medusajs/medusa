import { existsSync, readFileSync, realpathSync } from "fs"
import { createRequire } from "module"
import path from "path"

/**
 * Resolves a package the way a file in `@medusajs/medusa`'s dist folder would,
 * whichever node_modules layout the app is installed with.
 */
export function resolveFrom(medusaDist: string, request: string): string {
  return createRequire(path.join(medusaDist, "index.js")).resolve(request)
}

const packageRoots = new Map<string, string | null>()
export function findPackageRoot(file: string): string | null {
  const dir = path.dirname(file)
  if (packageRoots.has(dir)) {
    return packageRoots.get(dir)!
  }
  const root = existsSync(path.join(dir, "package.json"))
    ? dir
    : path.dirname(dir) === dir
      ? null
      : findPackageRoot(dir)
  packageRoots.set(dir, root)
  return root
}

/**
 * The root of the closest package with a name: a folder inside a package that
 * has its own `package.json` (e.g. `dist/esm` with `{ "type": "module" }`)
 * belongs to the package around it.
 */
export function findNamedPackageRoot(file: string): string | null {
  for (let root = findPackageRoot(file); root;) {
    if (readPackageName(root)) {
      return root
    }
    root = findPackageRoot(path.join(path.dirname(root), "x"))
  }
  return null
}

// Asked for every import the build resolves: read each package.json once
const packages = new Map<string, { name?: string; type?: string }>()
function readPackage(root: string): { name?: string; type?: string } {
  let found = packages.get(root)
  if (!found) {
    found = {}
    try {
      const { name, type } = JSON.parse(
        readFileSync(path.join(root, "package.json"), "utf8")
      )
      found = { name, type }
    } catch {}
    packages.set(root, found)
  }
  return found
}

export function readPackageName(root: string): string | undefined {
  return readPackage(root).name
}

/**
 * Whether the files of a package are ES modules unless their extension says
 * otherwise (`"type": "module"`).
 */
export function isModulePackage(root: string): boolean {
  return readPackage(root).type === "module"
}

/**
 * The name of the package a file belongs to: its closest `package.json`'s.
 */
export function packageNameOf(file: string): string | undefined {
  const root = findPackageRoot(file)
  return root ? readPackageName(root) : undefined
}

/**
 * A module's code directory: its package's `dist`, or the directory itself
 * for modules inside the app.
 */
export function packageDistOf(moduleDir: string) {
  const root = findPackageRoot(path.join(moduleDir, "x"))
  const dist = root && path.join(root, "dist")
  return dist && existsSync(dist) ? dist : moduleDir
}

// The closest directory with a package.json, as a path (not resolved). Unlike
// findPackageRoot, it isn't cached and never looks at the filesystem root.
export function nearestPackageDir(file: string): string | undefined {
  for (let dir = path.dirname(file); path.dirname(dir) !== dir;) {
    if (existsSync(path.join(dir, "package.json"))) {
      return dir
    }
    dir = path.dirname(dir)
  }
  return undefined
}

/**
 * The node_modules directory packages are really installed in: where
 * @medusajs/medusa resolves to (the repository root's in hoisted or pnpm
 * monorepos), falling back to the project's.
 */
export function findNodeModulesRoot(directory: string) {
  const fallback = path.join(directory, "node_modules")
  try {
    const medusa = realpathSync(
      createRequire(path.join(directory, "package.json")).resolve(
        "@medusajs/medusa"
      )
    )
    const marker = `${path.sep}node_modules${path.sep}`
    const at = medusa.indexOf(marker)
    return at === -1 ? fallback : medusa.slice(0, at + marker.length - 1)
  } catch {
    return fallback
  }
}

/**
 * Whether a folder is the compiled app (or inside it), the project, or a
 * folder above the compiled app. None of them is a package whose files may be
 * embedded in the bundle: the project holds what a configuration reads while
 * loading (certificates, secrets, `.env` files).
 */
export function isProjectOrAppDir(
  dir: string,
  { outDir, directory }: { outDir: string; directory: string }
) {
  return (
    dir === outDir ||
    dir.startsWith(outDir + path.sep) ||
    dir === directory ||
    outDir.startsWith(dir + path.sep)
  )
}

/**
 * Whether a file read at build time may be embedded in the bundle: only files
 * of installed packages (inside a `node_modules` directory) or of the packages
 * being bundled. Anything else (e.g. a certificate or secret a configuration
 * reads while loading) must never end up in the bundle.
 */
export function isEmbeddable(file: string, packageRoots: Iterable<string>) {
  let resolved = path.resolve(file)
  let real = false
  try {
    resolved = realpathSync(resolved)
    real = true
  } catch {
    // Non-existent path: check the normalized path as is
  }
  if (resolved.split(path.sep).includes("node_modules")) {
    return true
  }
  for (const root of packageRoots) {
    let targetRoot = path.resolve(root)
    if (real) {
      try {
        targetRoot = realpathSync(targetRoot)
      } catch {}
    }
    if (resolved.startsWith(targetRoot + path.sep)) {
      return true
    }
  }
  return false
}
