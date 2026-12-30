import { existsSync, readFileSync, realpathSync } from "fs"
import path from "path"
import { findPackageRoot } from "./packages"

export type DuplicatePackage = {
  name: string
  /** Where each copy is installed, with its version */
  copies: { root: string; version?: string }[]
  /** Peer dependencies the copies were installed with different versions of */
  peers: { name: string; versions: string[] }[]
}

function readPackage(root: string): Record<string, any> | undefined {
  try {
    return JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"))
  } catch {
    return undefined
  }
}

/** The version of a package as a file in `root` would resolve it */
function installedVersion(root: string, name: string): string | undefined {
  for (let dir = root; ; dir = path.dirname(dir)) {
    const candidate = path.join(dir, "node_modules", name)
    if (existsSync(path.join(candidate, "package.json"))) {
      return readPackage(candidate)?.version
    }
    if (path.dirname(dir) === dir) {
      return undefined
    }
  }
}

/**
 * Finds the Medusa packages that are installed in more than one place among
 * the files being bundled, also when every copy is the same version.
 *
 * A package manager installs a package again for a dependent whose peer
 * dependencies resolve differently (e.g. an app that depends on another major
 * version of a package Medusa needs). Each copy has its own module state, so
 * anything a package keeps in a variable exists twice, and classes of one copy
 * aren't those of the other.
 */
export function findDuplicatePackages(
  files: Iterable<string>,
  isChecked: (name: string) => boolean = (name) => name.startsWith("@medusajs/")
): DuplicatePackage[] {
  const realRoots = new Map<string, string>()
  const copies = new Map<string, Map<string, string | undefined>>()

  for (const file of files) {
    if (!file.split(path.sep).includes("node_modules")) {
      continue
    }
    const found = findPackageRoot(file)
    if (!found) {
      continue
    }
    let root = realRoots.get(found)
    if (root === undefined) {
      try {
        root = realpathSync(found)
      } catch {
        root = found
      }
      realRoots.set(found, root)
    }
    const pkg = readPackage(root)
    // A package.json without a name marks a folder inside a package (e.g.
    // `{"type": "commonjs"}` in a dist folder), not a package
    if (!pkg?.name || !isChecked(pkg.name)) {
      continue
    }
    if (!copies.has(pkg.name)) {
      copies.set(pkg.name, new Map())
    }
    copies.get(pkg.name)!.set(root, pkg.version)
  }

  const duplicates: DuplicatePackage[] = []
  for (const [name, roots] of copies) {
    if (roots.size < 2) {
      continue
    }
    const sorted = [...roots].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    const peerNames = new Set<string>()
    for (const [root] of sorted) {
      for (const peer of Object.keys(readPackage(root)?.peerDependencies ?? {})) {
        peerNames.add(peer)
      }
    }
    const peers: DuplicatePackage["peers"] = []
    for (const peer of [...peerNames].sort()) {
      const versions = new Set<string>()
      for (const [root] of sorted) {
        versions.add(installedVersion(root, peer) ?? "not installed")
      }
      if (versions.size > 1) {
        peers.push({ name: peer, versions: [...versions] })
      }
    }
    duplicates.push({
      name,
      copies: sorted.map(([root, version]) => ({ root, version })),
      peers,
    })
  }
  return duplicates.sort((a, b) => (a.name < b.name ? -1 : 1))
}

/**
 * The build warning for duplicate packages, with paths relative to
 * `directory`.
 */
export function describeDuplicatePackages(
  duplicates: DuplicatePackage[],
  directory: string
): string {
  const lines = duplicates.map(({ name, copies, peers }) => {
    const places = copies
      .map(
        ({ root, version }) =>
          `${version ?? "unknown version"} in ${path.relative(directory, root)}`
      )
      .join(", ")
    const cause = peers.length
      ? ` They were installed with different versions of ${peers
          .map((peer) => `${peer.name} (${peer.versions.join(", ")})`)
          .join(" and ")}.`
      : ""
    return `- ${name}: ${places}.${cause}`
  })
  return [
    `More than one copy of ${
      duplicates.length === 1 ? "a Medusa package is" : "some Medusa packages are"
    } installed:`,
    ...lines,
    "Each copy keeps its own state, which causes errors that are hard to trace, bundled or not. This usually comes from a dependency of your project that conflicts with one Medusa needs: use the version Medusa needs (or remove yours), then install again.",
  ].join("\n")
}
