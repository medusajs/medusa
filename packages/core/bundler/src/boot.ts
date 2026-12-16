import path from "path"
import { fileURLToPath } from "url"
import type { BundleAnalysis } from "./analysis"
import { displayKey, packageOfKey } from "./analyze"
import { findModule } from "./positions"

/** The parts of a V8 CPU profile (`Profiler.stop`) this reads */
export type CpuProfile = {
  nodes: {
    id: number
    callFrame: {
      functionName: string
      url: string
      lineNumber: number
      columnNumber: number
    }
    children?: number[]
  }[]
  /** The node on top of the stack at each sample, in time order */
  samples: number[]
  /** Microseconds since the previous sample */
  timeDeltas: number[]
}

type Time = {
  /** `runMs` and `loadMs` together */
  ms: number
  /** Time in the code's own functions */
  runMs: number
  /**
   * Time in the bundle's module loader on the way into it: mostly V8
   * compiling its code the first time it is used
   */
  loadMs: number
}

export type BootSummary = {
  /** Milliseconds of CPU time sampled, idle time excluded */
  cpuMs: number
  /** Time by package, largest first. `onDisk` ones were loaded from disk. */
  packages: ({ name: string; onDisk?: true } & Time)[]
  /** What `packages` leaves out */
  more: { count: number; ms: number }
  /** The modules with the most time */
  modules: ({ key: string; package: string } & Time)[]
  /** Time that belongs to no module, by what it is, largest first */
  other: { name: string; ms: number }[]
}

export const LOADING_MODULES = "loading modules"
export const GARBAGE_COLLECTOR = "garbage collector"
export const REGULAR_EXPRESSIONS = "regular expressions"
export const NODE = "node"

const ms = (microseconds: number) => microseconds / 1000
const byTime = (a: { ms: number }, b: { ms: number }) => b.ms - a.ms

function toFile(url: string): string {
  if (url.startsWith("file://")) {
    try {
      return fileURLToPath(url)
    } catch {}
  }
  return url
}

// What a profile node is: a module's index, or one of these
const IDLE = -2
const LOADER = -3

/**
 * Adds up a CPU profile of the bundle's boot, sample by sample, and says whose
 * the time is: a module's (looked up by where the function starts in the main
 * file, through the analysis's `positions`), a package loaded from disk,
 * Node's, the garbage collector's.
 *
 * Time in the bundle's own code that belongs to no module (esbuild's helper
 * that evaluates each module, the entry, the require hook) is the cost of
 * loading modules, mostly V8 compiling a module's code when it is first used.
 * V8 reports it on the helper, before the module's own code runs, so it is
 * given to the module that runs next below that helper in the call tree, or,
 * when the module ran too briefly to be sampled, to the module that required
 * it. What neither finds stays "loading modules".
 */
export function summarizeBoot(
  analysis: BundleAnalysis,
  profile: CpuProfile,
  { mainFile, limit }: { mainFile: string; limit: number }
): BootSummary {
  const { positions, modules } = analysis
  if (!positions) {
    throw new Error(
      'The analysis has no positions, so the profile cannot be matched to modules. Build the app again with "medusa build --bundle --analyze", with the same version of Medusa as this command\'s.'
    )
  }

  const appDir = path.dirname(mainFile) + path.sep
  const parentOf = new Map<number, number>()
  const kindOf = new Map<number, number | string>()
  // A string is a name in `other`, or `disk:<package>`
  for (const node of profile.nodes) {
    for (const child of node.children ?? []) {
      parentOf.set(child, node.id)
    }
    const { functionName, url, lineNumber, columnNumber } = node.callFrame
    const file = toFile(url)
    let kind: number | string
    if (functionName === "(idle)") {
      kind = IDLE
    } else if (file === mainFile) {
      const module = findModule(positions, lineNumber, columnNumber)
      kind = module === -1 || !modules[module] ? LOADER : module
    } else if (!file) {
      // V8's own frames, (garbage collector) and (program), and native
      // functions, which have a name and no file
      kind = functionName.startsWith("RegExp:")
        ? REGULAR_EXPRESSIONS
        : functionName.startsWith("(")
          ? functionName.replace(/^\(|\)$/g, "") || NODE
          : NODE
    } else if (file.startsWith("node:")) {
      kind = NODE
    } else {
      // A file the bundle left on disk: a copied package, or the app's own
      const owner = packageOfKey(file.split(path.sep).join("/"))
      kind = `disk:${
        owner === "(other)" && file.startsWith(appDir) ? "(app)" : owner
      }`
    }
    kindOf.set(node.id, kind)
  }
  const moduleOf = (id: number) => {
    const kind = kindOf.get(id)
    return typeof kind === "number" && kind >= 0 ? kind : undefined
  }

  // The module entered first on the way from `ancestor` down to `id`, null
  // when there is none, undefined when `id` is not below `ancestor`
  const enteredBelow = (ancestor: number, id: number) => {
    let entered: number | null = null
    let current: number | undefined = id
    while (current !== undefined && current !== ancestor) {
      entered = moduleOf(current) ?? entered
      current = parentOf.get(current)
    }
    return current === undefined ? undefined : entered
  }

  const { samples, timeDeltas } = profile
  const loaderOwner = (index: number): number | undefined => {
    const id = samples[index]
    for (let next = index + 1; next < samples.length; next++) {
      if (samples[next] === id) {
        continue
      }
      const entered = enteredBelow(id, samples[next])
      if (entered !== undefined && entered !== null) {
        return entered
      }
      break
    }
    // Nothing sampled below it: the module that required what was loading
    let current = parentOf.get(id)
    while (current !== undefined) {
      const module = moduleOf(current)
      if (module !== undefined) {
        return module
      }
      current = parentOf.get(current)
    }
    return undefined
  }

  const run = new Map<number, number>()
  const load = new Map<number, number>()
  const onDisk = new Map<string, number>()
  const other = new Map<string, number>()
  let total = 0
  const add = <K>(map: Map<K, number>, key: K, microseconds: number) =>
    map.set(key, (map.get(key) ?? 0) + microseconds)

  samples.forEach((id, index) => {
    const microseconds = timeDeltas[index] ?? 0
    const kind = kindOf.get(id)
    if (!microseconds || kind === undefined || kind === IDLE) {
      return
    }
    total += microseconds
    if (kind === LOADER) {
      const owner = loaderOwner(index)
      if (owner === undefined) {
        add(other, LOADING_MODULES, microseconds)
      } else {
        add(load, owner, microseconds)
      }
    } else if (typeof kind === "number") {
      add(run, kind, microseconds)
    } else if (kind.startsWith("disk:")) {
      add(onDisk, kind.slice(5), microseconds)
    } else {
      add(other, kind, microseconds)
    }
  })

  const moduleRows = [...new Set([...run.keys(), ...load.keys()])]
    .map((index) => {
      const runMs = ms(run.get(index) ?? 0)
      const loadMs = ms(load.get(index) ?? 0)
      return {
        key: modules[index].key,
        package: packageOfKey(modules[index].key),
        ms: runMs + loadMs,
        runMs,
        loadMs,
      }
    })
    .sort(byTime)

  const packages = new Map<string, BootSummary["packages"][number]>()
  for (const row of moduleRows) {
    const entry = packages.get(row.package) ?? {
      name: row.package,
      ms: 0,
      runMs: 0,
      loadMs: 0,
    }
    entry.ms += row.ms
    entry.runMs += row.runMs
    entry.loadMs += row.loadMs
    packages.set(row.package, entry)
  }
  for (const [name, microseconds] of onDisk) {
    const time = ms(microseconds)
    packages.set(`disk:${name}`, {
      name,
      ms: time,
      runMs: time,
      loadMs: 0,
      onDisk: true,
    })
  }
  const allPackages = [...packages.values()].sort(byTime)
  const shownPackages = limit > 0 ? allPackages.slice(0, limit) : allPackages
  const leftOut = allPackages.slice(shownPackages.length)

  return {
    cpuMs: ms(total),
    packages: shownPackages,
    more: {
      count: leftOut.length,
      ms: leftOut.reduce((sum, item) => sum + item.ms, 0),
    },
    modules: limit > 0 ? moduleRows.slice(0, limit) : moduleRows,
    other: [...other]
      .filter(([, microseconds]) => microseconds > 0)
      .map(([name, microseconds]) => ({ name, ms: ms(microseconds) }))
      .sort(byTime),
  }
}

const OTHER_MEANINGS: Record<string, string> = {
  [LOADING_MODULES]:
    "the bundle's module loader, where no module could be named for it",
  [NODE]: "Node's own modules and native functions (fs, path, vm, ...)",
  [GARBAGE_COLLECTOR]: "V8 freeing memory",
  [REGULAR_EXPRESSIONS]: "matching, wherever it was called from",
  program: "native code V8 can't tell apart from the profiler's own work",
}

function table(rows: string[][], align: ("left" | "right")[]): string[] {
  const widths = rows[0].map((_, column) =>
    Math.max(...rows.map((row) => row[column].length))
  )
  return rows.map((row) =>
    row
      .map((cell, column) =>
        align[column] === "right"
          ? cell.padStart(widths[column])
          : column === row.length - 1
            ? cell
            : cell.padEnd(widths[column])
      )
      .join("  ")
  )
}

const formatMs = (value: number) => `${value.toFixed(1)} ms`

/**
 * The summary as plain text for a terminal. `readyMs` is the time from the
 * start of the process until the server answered, when it was measured.
 */
export function formatBoot(
  summary: BootSummary,
  { readyMs }: { readyMs?: number } = {}
): string {
  const lines = [
    `Boot: ${
      readyMs === undefined ? "" : `ready after ${Math.round(readyMs)} ms, `
    }${Math.round(summary.cpuMs)} ms of CPU`,
    "",
    "Time by package (run: in its own functions, load: getting its modules ready, mostly compiling them):",
  ]
  const HEADER = ["total", "run", "load", ""]
  const ALIGN: ("left" | "right")[] = ["right", "right", "right", "left"]
  const packageRows = summary.packages.map((item) => [
    formatMs(item.ms),
    formatMs(item.runMs),
    formatMs(item.loadMs),
    item.onDisk ? `${item.name} (loaded from disk)` : item.name,
  ])
  if (summary.more.count) {
    packageRows.push([
      formatMs(summary.more.ms),
      "",
      "",
      `${summary.more.count} other package${summary.more.count === 1 ? "" : "s"}`,
    ])
  }
  lines.push(
    ...(packageRows.length
      ? table([HEADER, ...packageRows], ALIGN).map((line) => "  " + line)
      : ["  nothing"])
  )

  lines.push("", "Time by module:")
  lines.push(
    ...(summary.modules.length
      ? table(
          [
            HEADER,
            ...summary.modules.map((item) => [
              formatMs(item.ms),
              formatMs(item.runMs),
              formatMs(item.loadMs),
              displayKey(item.key),
            ]),
          ],
          ALIGN
        ).map((line) => "  " + line)
      : ["  nothing"])
  )

  if (summary.other.length) {
    lines.push("", "Not in a module:")
    lines.push(
      ...table(
        summary.other.map((item) => [formatMs(item.ms), item.name]),
        ["right", "left"]
      ).map((line) => "  " + line)
    )
    for (const item of summary.other) {
      const meaning = OTHER_MEANINGS[item.name]
      if (meaning) {
        lines.push(`  ${item.name}: ${meaning}.`)
      }
    }
  }
  return lines.join("\n")
}
