import { existsSync, readFileSync } from "fs"
import path from "path"
import type { BundleAnalysis, BundleAnalysisExternal } from "./analysis"
import { ANALYSIS_FILE_NAME } from "./constants"

type Status = BundleAnalysisExternal["status"]

/** What the reader says about each status, worst first */
const STATUSES: { status: Status; meaning: string; problem: boolean }[] = [
  {
    status: "not-installed",
    meaning:
      "not installed when the app was built, so the require fails at run time unless the code handles it",
    problem: true,
  },
  {
    status: "not-copied",
    meaning: "installed, but not in the bundle and not copied next to it",
    problem: true,
  },
  {
    status: "tooling",
    meaning:
      "build tooling, left out on purpose: a problem only when the app needs it at run time",
    problem: true,
  },
  {
    status: "optional",
    meaning:
      "an optional dependency of the package requiring it, not installed when the app was built",
    problem: false,
  },
  {
    status: "vendored",
    meaning: "has a native addon, copied whole",
    problem: false,
  },
  {
    status: "copied",
    meaning: "loaded from disk, copied next to the bundle",
    problem: false,
  },
]

const APP = "(app)"
const OTHER = "(other)"
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/**
 * Reads the analysis a bundled build wrote next to the bundle.
 */
export function readBundleAnalysis(outDir: string): BundleAnalysis {
  const file = path.join(outDir, ANALYSIS_FILE_NAME)
  if (!existsSync(file)) {
    throw new Error(
      `${file} was not found. It is written by "medusa build --bundle --analyze": run that first, in the project.`
    )
  }
  let analysis: BundleAnalysis
  try {
    analysis = JSON.parse(readFileSync(file, "utf8"))
  } catch (error) {
    throw new Error(
      `${file} could not be read: ${error.message}. Build the app again with "medusa build --bundle --analyze".`
    )
  }
  if (analysis?.version !== 1) {
    throw new Error(
      `${file} has version ${analysis?.version}, and this command reads version 1. Build the app again with "medusa build --bundle --analyze", with the same version of Medusa as this command's.`
    )
  }
  return analysis
}

// The package at the start of a path inside a node_modules folder (the last
// one, as pnpm and nested installs have several)
function packageInside(inside: string): string {
  const at = inside.lastIndexOf("node_modules/")
  const rest = at === -1 ? inside : inside.slice(at + "node_modules/".length)
  const parts = rest.split("/")
  return rest.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0]
}

/**
 * The package a module's key belongs to: its name (scoped ones included), or
 * `(app)` for the application's own files.
 */
export function packageOfKey(key: string): string {
  if (key.startsWith("nm:")) {
    return packageInside(key.slice(3))
  }
  if (key.startsWith("app:")) {
    // A package copied into the output's own node_modules is not the app's
    const inside = key.slice(4)
    return /(^|\/)node_modules\//.test(inside) ? packageInside(inside) : APP
  }
  return key.includes("node_modules/") ? packageInside(key) : OTHER
}

// The package a request names (empty for a path)
function packageOfRequest(request: string): string {
  if (request.startsWith(".") || path.isAbsolute(request)) {
    return ""
  }
  return packageInside(request)
}

export type BundleSummary = {
  bytes: number
  modules: number
  packages: { name: string; bytes: number; modules: number }[]
  /** What `packages` leaves out */
  morePackages: { count: number; bytes: number; modules: number }
  externals: {
    status: Status
    meaning: string
    /** Every request with this status */
    count: number
    entries: {
      request: string
      resolved?: string
      /** The packages whose files require it, for the statuses that are problems */
      requiredBy?: string[]
    }[]
    /** Requests of this status `entries` leaves out */
    more: number
  }[]
  copied: { name: string; files: number; bytes: number }[]
  moreCopied: { count: number; files: number; bytes: number }
  leftOut: string[]
  embedded: { files: number; bytes: number }
}

/**
 * What a bundle is made of, as plain data: the largest packages, what it
 * still loads from disk (and who requires what is missing), and what was left
 * out.
 */
export function summarizeBundle(
  analysis: BundleAnalysis,
  { limit: requested }: { limit: number }
): BundleSummary {
  // 0 lists everything
  const limit = requested > 0 ? requested : Infinity
  const byPackage = new Map<string, { bytes: number; modules: number }>()
  for (const module of analysis.modules) {
    const name = packageOfKey(module.key)
    const total = byPackage.get(name) ?? { bytes: 0, modules: 0 }
    total.bytes += module.bytes
    total.modules++
    byPackage.set(name, total)
  }
  const packages = [...byPackage.entries()]
    .map(([name, total]) => ({ name, ...total }))
    .sort((a, b) => b.bytes - a.bytes || compare(a.name, b.name))
  const rest = packages.slice(limit)

  const requesters = new Map<number, Set<string>>()
  for (const module of analysis.modules) {
    for (const index of module.externals ?? []) {
      const set = requesters.get(index) ?? new Set()
      set.add(packageOfKey(module.key))
      requesters.set(index, set)
    }
  }
  const externals = STATUSES.map(({ status, meaning, problem }) => {
    const entries = analysis.externals
      .map((external, index) => ({ external, index }))
      .filter(({ external }) => external.status === status)
      .map(({ external, index }) => ({
        request: external.request,
        ...(external.resolved ? { resolved: external.resolved } : {}),
        ...(problem
          ? { requiredBy: [...(requesters.get(index) ?? [])].sort(compare) }
          : {}),
      }))
    return {
      status,
      meaning,
      count: entries.length,
      entries: entries.slice(0, limit),
      more: Math.max(entries.length - limit, 0),
    }
  }).filter(({ count }) => count)

  const copied = [...analysis.copied].sort(
    (a, b) => b.bytes - a.bytes || compare(a.name, b.name)
  )
  const restCopied = copied.slice(limit)

  return {
    bytes: analysis.bytes,
    modules: analysis.modules.length,
    packages: packages.slice(0, limit),
    morePackages: {
      count: rest.length,
      bytes: rest.reduce((sum, item) => sum + item.bytes, 0),
      modules: rest.reduce((sum, item) => sum + item.modules, 0),
    },
    externals,
    copied: copied.slice(0, limit),
    moreCopied: {
      count: restCopied.length,
      files: restCopied.reduce((sum, item) => sum + item.files, 0),
      bytes: restCopied.reduce((sum, item) => sum + item.bytes, 0),
    },
    leftOut: analysis.leftOut,
    embedded: analysis.embedded,
  }
}

export type BundleExplanation = {
  query: string
  /** Whether the query matched a module or an external */
  found: boolean
  /** Whether any of the matching files is compiled into the bundle */
  bundled: boolean
  /** The package, when the query named one */
  package?: string
  modules: { count: number; bytes: number; keys: string[] }
  /** Shortest ways the bundle gets to it, from a root to the first match */
  chains: string[][]
  externals: {
    request: string
    status: Status
    resolved?: string
    importedBy: string[]
    /** Modules that require it, `importedBy` holds the first ones */
    total: number
  }[]
  /**
   * Matching module entries the build left out, because the configuration it
   * saw didn't enable them
   */
  leftOut: string[]
}

const MAX_CHAINS = 5
const MAX_IMPORTERS = 10
const MAX_KEYS = 10

/**
 * Why something is in the bundle (or not): the modules a package name or part
 * of a file's key matches, how the bundle reaches them from the files it can
 * load by path, and the matching requests it leaves for run time.
 */
export function explainBundle(
  analysis: BundleAnalysis,
  query: string
): BundleExplanation {
  const { modules, externals } = analysis
  const exactModules = modules.map(
    (module) => packageOfKey(module.key) === query
  )
  const exactExternals = externals.map(
    (external) =>
      external.request === query ||
      packageOfRequest(external.request) === query ||
      (!!external.resolved && packageOfKey(external.resolved) === query)
  )
  const exact =
    exactModules.some(Boolean) ||
    exactExternals.some(Boolean) ||
    analysis.leftOut.includes(query)
  const leftOut = analysis.leftOut.filter((name) =>
    exact ? name === query : name.includes(query)
  )
  const matchedModules = modules.map((module, index) =>
    exact ? exactModules[index] : module.key.includes(query)
  )
  const matchedExternals = externals.map((external, index) =>
    exact
      ? exactExternals[index]
      : external.request.includes(query) || !!external.resolved?.includes(query)
  )

  const matched = modules.filter((_, index) => matchedModules[index])
  const importers = new Map<number, string[]>()
  modules.forEach((module) => {
    for (const index of module.externals ?? []) {
      if (matchedExternals[index]) {
        importers.set(index, [...(importers.get(index) ?? []), module.key])
      }
    }
  })
  const matchingExternals = externals
    .map((external, index) => ({ external, index }))
    .filter(({ index }) => matchedExternals[index])
    .map(({ external, index }) => {
      const keys = importers.get(index) ?? []
      return {
        request: external.request,
        status: external.status,
        ...(external.resolved ? { resolved: external.resolved } : {}),
        importedBy: keys.slice(0, MAX_IMPORTERS),
        total: keys.length,
      }
    })

  return {
    query,
    found:
      matched.length > 0 || matchingExternals.length > 0 || leftOut.length > 0,
    bundled: matched.length > 0,
    ...(exact && matched.length ? { package: query } : {}),
    modules: {
      count: matched.length,
      bytes: matched.reduce((sum, module) => sum + module.bytes, 0),
      keys: matched.slice(0, MAX_KEYS).map((module) => module.key),
    },
    chains: findChains(analysis, matchedModules),
    externals: matchingExternals,
    leftOut,
  }
}

/**
 * Up to MAX_CHAINS shortest import chains to the matched modules, each from a
 * root to the first match on the way. Chains from the app come before chains
 * from packages. A root that is itself a match only starts a chain when there
 * is no other.
 */
function findChains(analysis: BundleAnalysis, matched: boolean[]): string[][] {
  const { modules } = analysis
  const roots = modules
    .map((module, index) => (module.root ? index : -1))
    .filter((index) => index !== -1)
  const startsInApp = (index: number) =>
    packageOfKey(modules[index].key) === APP
  const candidates = roots.filter((index) => !matched[index])
  const tiers = [
    candidates.filter(startsInApp),
    candidates.filter((index) => !startsInApp(index)),
  ]

  const chains: string[][] = []
  for (const sources of tiers) {
    chains.push(
      ...shortestChains(modules, sources, matched, MAX_CHAINS - chains.length)
    )
    if (chains.length >= MAX_CHAINS) {
      return chains
    }
  }
  if (!chains.length) {
    // Only reached from matched roots: the match is its own chain
    roots
      .filter((index) => matched[index])
      .slice(0, MAX_CHAINS)
      .forEach((index) => chains.push([modules[index].key]))
  }
  return chains
}

// Breadth-first from the sources. Modules that match end a chain, so they
// are reached but not walked through.
function shortestChains(
  modules: BundleAnalysis["modules"],
  sources: number[],
  matched: boolean[],
  max: number
): string[][] {
  if (max <= 0 || !sources.length) {
    return []
  }
  const distance = new Map<number, number>(sources.map((index) => [index, 0]))
  const parents = new Map<number, number[]>()
  let layer = sources
  const reached: number[] = []
  while (layer.length && !reached.length) {
    const next: number[] = []
    for (const index of layer) {
      for (const target of modules[index].imports ?? []) {
        const known = distance.get(target)
        if (known === undefined) {
          distance.set(target, distance.get(index)! + 1)
          parents.set(target, [index])
          next.push(target)
          if (matched[target]) {
            reached.push(target)
          }
        } else if (known === distance.get(index)! + 1) {
          parents.get(target)!.push(index)
        }
      }
    }
    // A match ends its chain: nothing is walked through it
    layer = next.filter((index) => !matched[index])
  }

  const chains: string[][] = []
  const walk = (index: number, tail: number[]) => {
    if (chains.length >= max) {
      return
    }
    const chain = [index, ...tail]
    const up = parents.get(index)
    if (!up) {
      chains.push(chain.map((item) => modules[item].key))
      return
    }
    for (const parent of up.slice().sort((a, b) => a - b)) {
      walk(parent, chain)
    }
  }
  for (const target of reached.sort((a, b) => a - b)) {
    walk(target, [])
  }
  return chains
}

// Columns are as wide as their widest cell
function table(rows: string[][], align: ("left" | "right")[] = []): string[] {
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

function formatSize(bytes: number): string {
  if (bytes >= 1e6) {
    return `${(bytes / 1e6).toFixed(2)} MB`
  }
  if (bytes >= 1e3) {
    return `${(bytes / 1e3).toFixed(1)} KB`
  }
  return `${bytes} B`
}

// A key as a person reads it: a package's file by the package's name, not by
// where a package manager put it (pnpm's `.pnpm/<id>/node_modules/`)
export function displayKey(key: string): string {
  const at = key.lastIndexOf("node_modules/")
  if (at !== -1) {
    return key.slice(at + "node_modules/".length)
  }
  // The app's own files keep their prefix, which tells them from a package's
  return key.replace(/^nm:/, "")
}

const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? "" : "s"}`

/**
 * The summary as plain text for a terminal.
 */
export function formatSummary(summary: BundleSummary): string {
  const lines = [
    `Bundle: ${formatSize(summary.bytes)}, ${plural(summary.modules, "module")}`,
    "",
    "Largest packages (bytes the bundle contains of each):",
  ]
  const rows = summary.packages.map((item) => [
    item.name,
    formatSize(item.bytes),
    plural(item.modules, "module"),
  ])
  if (summary.morePackages.count) {
    rows.push([
      `${plural(summary.morePackages.count, "other package")}`,
      formatSize(summary.morePackages.bytes),
      plural(summary.morePackages.modules, "module"),
    ])
  }
  lines.push(...table(rows, ["left", "right", "right"]).map((l) => "  " + l))

  lines.push("", "Loaded from disk at run time:")
  if (!summary.externals.length) {
    lines.push("  nothing")
  }
  for (const group of summary.externals) {
    lines.push(
      `  ${group.status} (${plural(group.count, "request")}): ${group.meaning}`
    )
    const problem = group.entries.some((entry) => entry.requiredBy)
    if (problem) {
      for (const entry of group.entries) {
        lines.push(
          `    ${entry.request}, required by ${entry.requiredBy!.join(", ")}`
        )
      }
      if (group.more) {
        lines.push(`    and ${group.more} more`)
      }
    }
  }

  lines.push("", "Copied next to the bundle (node_modules):")
  if (!summary.copied.length) {
    lines.push("  nothing")
  } else {
    const copiedRows = summary.copied.map((item) => [
      item.name,
      formatSize(item.bytes),
      plural(item.files, "file"),
    ])
    if (summary.moreCopied.count) {
      copiedRows.push([
        plural(summary.moreCopied.count, "other package"),
        formatSize(summary.moreCopied.bytes),
        plural(summary.moreCopied.files, "file"),
      ])
    }
    lines.push(
      ...table(copiedRows, ["left", "right", "right"]).map((l) => "  " + l)
    )
  }

  lines.push(
    "",
    `Left out (not enabled in the configuration the build saw): ${
      summary.leftOut.length ? summary.leftOut.join(", ") : "nothing"
    }`,
    `Embedded for the virtual fs: ${plural(summary.embedded.files, "file")}, ${formatSize(
      summary.embedded.bytes
    )}`
  )
  return lines.join("\n")
}

/**
 * The explanation as plain text for a terminal.
 */
export function formatExplanation(explanation: BundleExplanation): string {
  if (!explanation.found) {
    return `Nothing in the bundle matches "${explanation.query}": no file compiled in, no request left to run time, and nothing left out by that name. Check the spelling, or part of a file's path.`
  }
  const lines: string[] = []
  if (explanation.bundled) {
    lines.push(
      `${explanation.package ?? explanation.query} is bundled: ${plural(
        explanation.modules.count,
        "module"
      )}, ${formatSize(explanation.modules.bytes)}`
    )
    if (explanation.modules.count > explanation.modules.keys.length) {
      lines.push(
        ...explanation.modules.keys.map((key) => `  ${displayKey(key)}`),
        `  and ${explanation.modules.count - explanation.modules.keys.length} more`
      )
    } else {
      lines.push(
        ...explanation.modules.keys.map((key) => `  ${displayKey(key)}`)
      )
    }
    lines.push("")
    if (explanation.chains.length) {
      lines.push("Reached through:")
      explanation.chains.forEach((chain, index) => {
        lines.push(
          `  ${index + 1}. ${chain.map(displayKey).join("\n     -> ")}`
        )
      })
    } else {
      lines.push(
        "No chain of imports from a file the bundle loads by path reaches it."
      )
    }
  } else {
    lines.push(`${explanation.query} is not compiled into the bundle.`)
  }
  if (explanation.leftOut.length) {
    lines.push(
      "",
      "Left out of the bundle, because the configuration the build saw did not enable it:",
      ...explanation.leftOut.map((name) => `  ${name}`),
      "  Loading it at run time fails. Enable it in the configuration the build sees (a variable that is only set at run time is not seen), then build again."
    )
  }
  if (explanation.externals.length) {
    lines.push("", "Required at run time, not compiled in:")
    for (const external of explanation.externals) {
      const meaning = STATUSES.find(
        ({ status }) => status === external.status
      )!.meaning
      lines.push(
        `  ${external.request}: ${external.status} (${meaning})`,
        ...(external.resolved
          ? [`    resolved to ${displayKey(external.resolved)}`]
          : []),
        `    required by ${external.importedBy.map(displayKey).join(", ")}${
          external.total > external.importedBy.length
            ? ` and ${external.total - external.importedBy.length} more`
            : ""
        }`
      )
    }
  }
  return lines.join("\n")
}
