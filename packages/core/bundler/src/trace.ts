import {
  copyFileSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  Stats,
  symlinkSync,
} from "fs"
import { fork } from "child_process"
import { createRequire } from "module"
import path from "path"
import { ENTRY_FILE_NAME } from "./constants"
import { findPackageRoot, nearestPackageDir, readPackageName } from "./packages"
import { BUILD_TOOLING, createLeftOut, type LeftOutInput } from "./selection"

/**
 * What the trace needs, as plain data: it runs in another process.
 */
export type TraceInput = {
  /** The bundled files to trace from */
  entries: string[]
  outDir: string
  nodeModulesRoot: string
  directory: string
  /** What the build deliberately keeps out of the bundle (see createLeftOut) */
  leftOut: LeftOutInput
}

export type Trace = {
  /** Every file and link the entries can load, as absolute paths */
  files: string[]
  /** The ones reached other than through a plain require or import */
  dynamic: string[]
  /** The ones a file of the app (not of a package) loads */
  fromApp: string[]
}

/**
 * What bundled code can still load from disk that the bundle doesn't contain:
 * native binaries, files read with fs, targets of requires esbuild can't
 * follow. Traced with @vercel/nft (as Next.js's standalone output is).
 */
export async function traceFiles({
  entries,
  outDir,
  nodeModulesRoot,
  directory,
  leftOut: leftOutInput,
}: TraceInput): Promise<Trace> {
  const { nodeFileTrace } = require("@vercel/nft")
  const leftOut = createLeftOut(leftOutInput)
  // Only the project, its packages and linked ones: paths built at runtime
  // (e.g. from os.homedir()) would otherwise pull in unrelated folders
  const roots = new Set([nodeModulesRoot, outDir, directory])
  for (const entry of entries) {
    if (!entry.startsWith(nodeModulesRoot + path.sep)) {
      const root = findPackageRoot(entry)
      if (root) {
        roots.add(root)
      }
    }
  }
  const rootList = [...roots]
  const withinRoots = (file: string) =>
    rootList.some((root) => file === root || file.startsWith(root + path.sep))
  // Asked about the same path for each file that reaches it
  const entryFile = path.join(outDir, ENTRY_FILE_NAME)
  const ignored = new Map<string, boolean>()
  const { fileList, reasons } = await nodeFileTrace(entries, {
    base: "/",
    processCwd: directory,
    mixedModules: true,
    ignore: (relative: string) => {
      let result = ignored.get(relative)
      if (result === undefined) {
        const file = path.join("/", relative)
        result =
          file === entryFile ||
          !withinRoots(file) ||
          isBuildToolingPath(file) ||
          leftOut(file)
        ignored.set(relative, result)
      }
      return result
    },
  })

  const appPrefix = path.relative("/", outDir) + path.sep
  const isAppFile = (relative: string) =>
    relative.startsWith(appPrefix) &&
    !relative.includes(`${path.sep}node_modules${path.sep}`)
  const files: string[] = []
  const dynamic: string[] = []
  const fromApp: string[] = []
  for (const relative of fileList as Set<string>) {
    const file = path.join("/", relative)
    const reason = reasons.get(relative)
    files.push(file)
    if (
      (reason?.type ?? []).some(
        (type: string) => !STATIC_TRACE_REASONS.has(type)
      )
    ) {
      dynamic.push(file)
    }
    if (!isAppFile(relative) && [...(reason?.parents ?? [])].some(isAppFile)) {
      fromApp.push(file)
    }
  }
  return { files, dynamic, fromApp }
}

/**
 * Runs the trace in a process of its own, so it goes on while esbuild
 * bundles: the two take about as long and neither needs the other's result.
 * (A worker thread runs it a third slower than a process does.)
 */
export function startTrace(input: TraceInput): {
  result: Promise<Trace>
  stop: () => void
} {
  const processFile = path.join(__dirname, "trace-process.js")
  // Run from the TypeScript sources (tests): there is no compiled file to run
  if (!existsSync(processFile)) {
    return { result: traceFiles(input), stop: () => {} }
  }
  const child = fork(processFile, {
    stdio: ["ignore", "inherit", "inherit", "ipc"],
  })
  const result = new Promise<Trace>((resolve, reject) => {
    child.once("message", (message: { trace?: Trace; error?: string }) => {
      if (message.trace) {
        resolve(message.trace)
      } else {
        reject(
          new Error(`Unable to trace the bundle's files: ${message.error}`)
        )
      }
    })
    child.once("error", reject)
    child.once("exit", (code, signal) => {
      reject(
        new Error(
          `Unable to trace the bundle's files: the trace stopped (${
            signal ?? `exit code ${code}`
          })`
        )
      )
    })
  })
  // The caller awaits it once the bundle is written: a failure before that
  // must not count as unhandled
  result.catch(() => {})
  child.send(input)
  return { result, stop: () => void child.kill() }
}

/**
 * Whether a trace made before packages were copied into the output's
 * node_modules (`vendorPackages`) differs from one made after: a file of the
 * app that loads one of those packages finds the copy in the output first,
 * which isn't traced, instead of the installed package.
 */
export function isTraceOutdated(trace: Trace, vendoredRoots: string[]) {
  return trace.fromApp.some((file) =>
    vendoredRoots.some((root) => file.startsWith(root + path.sep))
  )
}

/**
 * Copies what the trace found and the bundle doesn't contain next to the
 * bundle, in the same node_modules layout, symlinks included, so lookups
 * resolve as they would unbundled (see the requires rewritten in
 * `keepIdentity`).
 */
export function copyTracedFiles({
  trace,
  bundled,
  addressable,
  outDir,
  nodeModulesRoot,
}: {
  trace: Trace
  /** Files compiled into the bundle */
  bundled: Set<string>
  /** Bundled files the bundle can load by path at runtime */
  addressable: Set<string>
  outDir: string
  nodeModulesRoot: string
}): { files: number; bytes: number } {
  // Compiled in, but loadable only if nothing reaches it other than through
  // requires esbuild followed too
  const reachedDynamically = new Set(trace.dynamic)

  const candidates: { file: string; stat: Stats }[] = []
  // Packages with something to copy besides their manifest and links: only
  // those get a package.json and links. A package that's fully bundled must
  // leave nothing behind, or lookups would find a package without its code
  // (instead of resolving it from the bundle).
  const withContent = new Set<string>()
  for (const file of trace.files) {
    if (
      !file.startsWith(nodeModulesRoot + path.sep) ||
      file.startsWith(outDir + path.sep) ||
      /\.(d\.ts|map)$/.test(file) ||
      addressable.has(file) ||
      (bundled.has(file) && !reachedDynamically.has(file))
    ) {
      continue
    }
    const stat = lstatSync(file, { throwIfNoEntry: false })
    if (!stat) {
      continue
    }
    candidates.push({ file, stat })
    if (stat.isFile() && path.basename(file) !== "package.json") {
      const root = nearestPackageDir(file)
      if (root) {
        withContent.add(root)
      }
    }
  }

  const target = path.join(outDir, "node_modules")
  let files = 0
  let bytes = 0
  for (const { file, stat } of candidates) {
    if (stat.isSymbolicLink()) {
      const linked = realpathSync(file)
      if (!withContent.has(nearestPackageDir(path.join(linked, "x")) ?? "")) {
        continue
      }
    } else if (
      path.basename(file) === "package.json" &&
      !withContent.has(path.dirname(file))
    ) {
      continue
    }
    const destination = path.join(target, path.relative(nodeModulesRoot, file))
    if (existsSync(destination)) {
      continue
    }
    mkdirSync(path.dirname(destination), { recursive: true })
    if (stat.isSymbolicLink()) {
      // pnpm's links are relative, and stay valid inside the copied tree
      symlinkSync(readlinkSync(file), destination)
    } else if (stat.isFile()) {
      copyFileSync(file, destination)
      files++
      bytes += stat.size
    }
  }
  return { files, bytes }
}

// Reasons @vercel/nft records for a file reached by a plain require/import
const STATIC_TRACE_REASONS = new Set(["initial", "resolve", "dependency"])

// By the path of the package in node_modules (not its package.json's name, as
// readPackageName gives): the trace skips files without reading anything
function isBuildToolingPath(file: string): boolean {
  const match = file.match(/.*node_modules[\\/]((?:@[^\\/]+[\\/])?[^\\/]+)/)
  return !!match && BUILD_TOOLING.test(match[1].split(path.sep).join("/"))
}

/**
 * Copies packages into `<outDir>/node_modules`, with their dependencies.
 * Returns where each copied package is installed, by name.
 */
export function vendorPackages(
  roots: Iterable<string>,
  outDir: string,
  logger: { warn(message: string): void } = console
) {
  const target = path.join(outDir, "node_modules")
  const queue = [...roots]
  const copied = new Map<string, string>()
  const seen = new Set<string>()
  const versions = new Map<string, { root: string; version: string }>()
  while (queue.length) {
    const root = realpathSync(queue.pop()!)
    if (seen.has(root)) {
      continue
    }
    seen.add(root)
    const name = readPackageName(root)
    if (!name) {
      continue
    }
    const pkg = JSON.parse(
      readFileSync(path.join(root, "package.json"), "utf8")
    )
    // The first copy can be unversioned. Still compare all known versions.
    const known = versions.get(name)
    if (typeof pkg.version === "string" && pkg.version) {
      if (known && known.version !== pkg.version) {
        throw new Error(
          `Cannot vendor "${name}": ${known.version} at "${known.root}" and ${pkg.version} at "${root}" ` +
            `both target "node_modules/${name}". Align the installed versions and rebuild.`
        )
      }
      if (!known) {
        versions.set(name, { root, version: pkg.version })
      }
    }
    const previous = copied.get(name)
    if (previous !== undefined) {
      logger.warn(
        `Multiple installations of "${name}" target "node_modules/${name}". ` +
          `Keeping "${previous}" instead of "${root}". Check for different peer dependencies.`
      )
      continue
    }
    copied.set(name, root)
    mkdirSync(path.dirname(path.join(target, name)), { recursive: true })
    cpSync(root, path.join(target, name), {
      recursive: true,
      dereference: true,
      filter: (src) =>
        !src.slice(root.length).includes(`${path.sep}node_modules`),
    })
    const req = createRequire(path.join(root, "package.json"))
    for (const dependency of Object.keys({
      ...pkg.dependencies,
      ...pkg.optionalDependencies,
    })) {
      try {
        queue.push(path.dirname(req.resolve(`${dependency}/package.json`)))
      } catch {
        try {
          const root = findPackageRoot(req.resolve(dependency))
          if (root) {
            queue.push(root)
          }
        } catch {
          // An optional dependency may not be installed on this platform.
        }
      }
    }
  }
  return copied
}

/**
 * The `package.json` of every package under a `node_modules` folder (including
 * the ones nested in a package's own `node_modules`), relative to it, sorted.
 */
export function listCopiedPackages(nodeModules: string): string[] {
  const found: string[] = []
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      // Links point into the same tree: their targets are listed themselves
      if (!entry.isDirectory()) {
        continue
      }
      const child = path.join(dir, entry.name)
      if (existsSync(path.join(child, "package.json"))) {
        found.push(path.relative(nodeModules, path.join(child, "package.json")))
        // Inside a package, only its own node_modules hold more packages
        const nested = path.join(child, "node_modules")
        if (existsSync(nested)) {
          walk(nested)
        }
      } else {
        walk(child)
      }
    }
  }
  if (existsSync(nodeModules)) {
    walk(nodeModules)
  }
  return found.sort()
}
