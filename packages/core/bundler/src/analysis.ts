import {
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
  type Dirent,
} from "fs"
import Module, { createRequire } from "module"
import path from "path"
import {
  ANALYSIS_FILE_NAME,
  ENTRY_FILE_NAME,
  EXTERNAL_PREFIX,
  MAIN_FILE_NAME,
} from "./constants"
import { findPackageRoot, packageNameOf } from "./packages"
import { createPositions, type PositionRun } from "./positions"
import { BUILD_TOOLING } from "./selection"
import { listCopiedPackages } from "./trace"

export type BundleAnalysisModule = {
  /** Relocatable key from createPathKeys (app:..., nm:...) */
  key: string
  /** Bytes this file contributes to the output (0 if esbuild reports none) */
  bytes: number
  /** Indices into `modules` of the bundled files it imports */
  imports?: number[]
  /** Indices into `externals` of what it requires at run time */
  externals?: number[]
  /** Addressable by path at run time (in the bundle's registry) */
  root?: true
}

export type BundleAnalysisExternal = {
  /** The specifier as written, or the package-relative form for vendored ones */
  request: string
  status:
    | "copied"
    | "vendored"
    | "tooling"
    | "optional"
    | "not-installed"
    | "not-copied"
  /** Key of the file it resolved to at build time, when it resolved */
  resolved?: string
}

/**
 * What a build compiled into the bundle and what it still loads from disk,
 * written next to the bundle for `medusa bundle:analyze`.
 */
export type BundleAnalysis = {
  version: 1
  /** Size of medusa-bundle.main.js in bytes */
  bytes: number
  /** Every file compiled into the bundle, sorted by key */
  modules: BundleAnalysisModule[]
  /** What bundled code requires at run time, other than Node's own modules */
  externals: BundleAnalysisExternal[]
  /** Packages copied next to the bundle, by name, sorted */
  copied: { name: string; files: number; bytes: number }[]
  /** Module entries of @medusajs/medusa left out because they weren't enabled */
  leftOut: string[]
  /** Files embedded as text for the virtual fs */
  embedded: { files: number; bytes: number }
  /**
   * Which module each part of the main file belongs to, for the boot profile
   * (`medusa bundle:analyze --boot`). Runs in file order: from the generated
   * position (0-based line and column) up to the next run, the code belongs to
   * `modules[module]`, or to none when `module` is -1 (esbuild's helpers at the
   * start of the file, the entry). See `findModule` in `positions.ts` for how
   * a function's position is looked up. Written only with the source map.
   */
  positions?: PositionRun[]
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

// A plugin namespace (`ns:path`), as opposed to a Windows drive letter
const NAMESPACED = /^[A-Za-z][\w-]+:/

/**
 * Where the bundle looks for a file at run time, inside the output folder:
 * an app file is itself, a package's file is in the output's node_modules.
 */
function outputPathOf(
  file: string,
  { outDir, nodeModulesRoot }: { outDir: string; nodeModulesRoot: string }
): string | undefined {
  if (file.startsWith(outDir + path.sep)) {
    return file
  }
  if (file.startsWith(nodeModulesRoot + path.sep)) {
    return path.join(
      outDir,
      "node_modules",
      path.relative(nodeModulesRoot, file)
    )
  }
  return undefined
}

// The package a request names, or nothing for a path
function packageOfRequest(request: string): string | undefined {
  if (request.startsWith(".") || path.isAbsolute(request)) {
    return undefined
  }
  const parts = request.split("/")
  return request.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0]
}

/**
 * Whether the package a file belongs to declares `name` as a dependency it
 * can do without (a database driver of a query builder, say): such a require
 * is expected to fail where the dependency isn't installed.
 */
function createOptionalDependencies() {
  const declared = new Map<string, Set<string>>()
  return (importer: string, name: string): boolean => {
    const root = findPackageRoot(importer)
    if (!root) {
      return false
    }
    let optional = declared.get(root)
    if (!optional) {
      optional = new Set()
      try {
        const manifest = JSON.parse(
          readFileSync(path.join(root, "package.json"), "utf8")
        )
        Object.keys(manifest.optionalDependencies ?? {}).forEach((key) =>
          optional!.add(key)
        )
        for (const [key, meta] of Object.entries<any>(
          manifest.peerDependenciesMeta ?? {}
        )) {
          if (meta?.optional) {
            optional.add(key)
          }
        }
      } catch {}
      declared.set(root, optional)
    }
    return optional.has(name)
  }
}

/**
 * The packages copied into the output's node_modules, by name (the last
 * `node_modules/` segment of their path: pnpm's `.pnpm/<id>/node_modules/<name>`
 * and nested copies included), with their file count and size.
 */
function measureCopiedPackages(nodeModules: string) {
  const byName = new Map<string, { files: number; bytes: number }>()
  for (const manifest of listCopiedPackages(nodeModules)) {
    const dir = path.dirname(manifest).split(path.sep).join("/")
    const at = dir.lastIndexOf("node_modules/")
    const name = at === -1 ? dir : dir.slice(at + "node_modules/".length)
    const total = byName.get(name) ?? { files: 0, bytes: 0 }
    const walk = (current: string) => {
      for (const entry of readdirSync(current, {
        withFileTypes: true,
      }) as Dirent[]) {
        const file = path.join(current, entry.name)
        // Links point into the same tree, and a package's nested packages
        // are listed on their own
        if (entry.isDirectory()) {
          if (entry.name !== "node_modules") {
            walk(file)
          }
        } else if (entry.isFile()) {
          total.files++
          total.bytes += statSync(file).size
        }
      }
    }
    walk(path.join(nodeModules, path.dirname(manifest)))
    byName.set(name, total)
  }
  return [...byName.entries()]
    .sort(([a], [b]) => compare(a, b))
    .map(([name, { files, bytes }]) => ({ name, files, bytes }))
}

export function createBundleAnalysis({
  outDir,
  nodeModulesRoot,
  metafile,
  toKey,
  registry,
  unusedModules,
  embedded,
  sourceMap,
}: {
  outDir: string
  nodeModulesRoot: string
  /** esbuild's metafile of the bundle step */
  metafile: any
  toKey: (file: string) => string
  /** Keys of what the bundle can load by path at run time */
  registry: Iterable<string>
  /** The module entries left out, by file, with the name they're imported by */
  unusedModules: Record<string, string>
  /** What was embedded for the virtual fs, by key */
  embedded: Record<string, string>
  /** esbuild's source map of the main file (sources, no contents), as JSON */
  sourceMap?: string
}): BundleAnalysis {
  const mainFile = path.join(outDir, MAIN_FILE_NAME)
  const entryFile = path.join(outDir, ENTRY_FILE_NAME)
  const roots = new Set(registry)
  const output: any = Object.entries<any>(metafile.outputs).find(
    ([name]) => path.resolve(name) === mainFile
  )?.[1]

  // Input paths are relative to esbuild's working directory. Files the
  // plugins load are in the default namespace, so none carries a prefix.
  const files = new Map<string, { file: string; key: string; input: any }>()
  for (const [name, input] of Object.entries<any>(metafile.inputs)) {
    if (NAMESPACED.test(name)) {
      continue
    }
    const file = path.resolve(name)
    if (file !== entryFile) {
      files.set(name, { file, key: toKey(file), input })
    }
  }
  const keys = [...new Set([...files.values()].map(({ key }) => key))].sort(
    compare
  )
  const indexOfKey = new Map(keys.map((key, index) => [key, index]))

  const resolutions = new Map<string, string | undefined>()
  const resolveFrom = (importer: string, request: string) => {
    const cacheKey = `${path.dirname(importer)}\0${request}`
    if (!resolutions.has(cacheKey)) {
      let resolved: string | undefined
      try {
        resolved = createRequire(importer).resolve(request)
      } catch {}
      resolutions.set(cacheKey, resolved)
    }
    return resolutions.get(cacheKey)
  }
  const isOptionalDependency = createOptionalDependencies()
  const classify = (
    importer: string,
    imported: string
  ): BundleAnalysisExternal | undefined => {
    if (imported.startsWith(EXTERNAL_PREFIX)) {
      const key = imported.slice(EXTERNAL_PREFIX.length)
      return {
        request: key.replace(/^nm:/, ""),
        status: "vendored",
        resolved: key,
      }
    }
    // Node's own modules, and esbuild's helpers (`<runtime>`)
    if (Module.isBuiltin(imported) || imported.startsWith("<")) {
      return undefined
    }
    if (BUILD_TOOLING.test(imported)) {
      return { request: imported, status: "tooling" }
    }
    const resolved = resolveFrom(importer, imported)
    if (!resolved) {
      const name = packageOfRequest(imported)
      return {
        request: imported,
        status:
          name && isOptionalDependency(importer, name)
            ? "optional"
            : "not-installed",
      }
    }
    const name = packageNameOf(resolved)
    if (name && BUILD_TOOLING.test(name)) {
      return { request: imported, status: "tooling", resolved: toKey(resolved) }
    }
    const deployed = outputPathOf(resolved, { outDir, nodeModulesRoot })
    return {
      request: imported,
      status: deployed && existsSync(deployed) ? "copied" : "not-copied",
      resolved: toKey(resolved),
    }
  }

  // An external is told apart by what it resolved to, not only its request:
  // the same request can resolve differently from two importers
  const externalId = (external: BundleAnalysisExternal) =>
    `${external.request}\0${external.status}\0${external.resolved ?? ""}`
  const found = new Map<string, BundleAnalysisExternal>()
  const requiredBy = new Map<string, Set<string>>()
  const importedBy = new Map<string, Set<string>>()
  for (const { file, key, input } of files.values()) {
    for (const imported of input.imports ?? []) {
      if (imported.external) {
        const external = classify(file, imported.path)
        if (external) {
          const id = externalId(external)
          found.set(id, external)
          requiredBy.set(key, (requiredBy.get(key) ?? new Set()).add(id))
        }
      } else if (files.has(imported.path)) {
        const target = files.get(imported.path)!.key
        importedBy.set(key, (importedBy.get(key) ?? new Set()).add(target))
      }
    }
  }
  const externals = [...found.entries()]
    .sort(([a], [b]) => compare(a, b))
    .map(([, external]) => external)
  const indexOfExternal = new Map(
    [...found.keys()].sort(compare).map((id, index) => [id, index])
  )

  const bytesOf = new Map<string, number>()
  for (const [name, { key }] of files) {
    bytesOf.set(
      key,
      (bytesOf.get(key) ?? 0) + (output?.inputs?.[name]?.bytesInOutput ?? 0)
    )
  }

  const modules: BundleAnalysisModule[] = keys.map((key) => {
    const entry: BundleAnalysisModule = { key, bytes: bytesOf.get(key) ?? 0 }
    const imports = [...(importedBy.get(key) ?? [])]
      .map((target) => indexOfKey.get(target)!)
      .sort((a, b) => a - b)
    if (imports.length) {
      entry.imports = imports
    }
    const required = [...(requiredBy.get(key) ?? [])]
      .map((id) => indexOfExternal.get(id)!)
      .sort((a, b) => a - b)
    if (required.length) {
      entry.externals = required
    }
    if (roots.has(key)) {
      entry.root = true
    }
    return entry
  })

  let embeddedBytes = 0
  for (const content of Object.values(embedded)) {
    embeddedBytes += Buffer.byteLength(content)
  }

  let positions: PositionRun[] | undefined
  if (sourceMap) {
    const map = JSON.parse(sourceMap)
    // Sources are relative to the map's folder, the output's
    positions = createPositions(map, (source) => {
      const index = indexOfKey.get(toKey(path.resolve(outDir, source)))
      return index ?? -1
    })
  }

  return {
    version: 1,
    bytes: statSync(mainFile).size,
    modules,
    externals,
    copied: measureCopiedPackages(path.join(outDir, "node_modules")),
    leftOut: Object.values(unusedModules).sort(compare),
    embedded: { files: Object.keys(embedded).length, bytes: embeddedBytes },
    ...(positions ? { positions } : {}),
  }
}

/**
 * Writes the analysis next to the bundle. A build that can't write it is
 * still a build: it only means `medusa bundle:analyze` has nothing to read.
 */
export function writeBundleAnalysis(
  options: Parameters<typeof createBundleAnalysis>[0] & {
    logger: { warn: (message: string) => void }
  }
) {
  try {
    writeFileSync(
      path.join(options.outDir, ANALYSIS_FILE_NAME),
      JSON.stringify(createBundleAnalysis(options))
    )
  } catch (error) {
    options.logger.warn(
      `Could not write ${ANALYSIS_FILE_NAME}, so medusa bundle:analyze has nothing to read: ${error.message}`
    )
  }
}
