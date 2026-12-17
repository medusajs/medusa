import path from "path"

// On some Node versions require() and require.resolve() pass identical
// arguments to _resolveFilename. Only count a direct call from Node's
// resolve helper, skipping the CJS loader frames Node may put in between.
// Inspect raw frames so source-map formatting can't itself trigger lookups.
function isRequireResolve() {
  const previous = Error.prepareStackTrace
  try {
    Error.prepareStackTrace = (_, frames) => {
      // Skip this helper and our _resolveFilename wrapper.
      const caller = frames
        .slice(2)
        .find(
          (frame) => frame.getFileName() !== "node:internal/modules/cjs/loader"
        )
      return caller?.getFileName() === "node:internal/modules/helpers"
        ? caller.getFunctionName()
        : undefined
    }
    return new Error().stack === "resolve"
  } finally {
    Error.prepareStackTrace = previous
  }
}

function describeLookup(value: string) {
  return JSON.stringify(
    value.length > 400 ? `${value.slice(0, 180)}...${value.slice(-217)}` : value
  )
}

/**
 * Records, for a self-contained bundle, what boot would otherwise look up on
 * disk outside the application: package resolutions (specifier -> file) and
 * small files read with fs (e.g. plugins' package.json).
 */
function recordDiskLookups(appRoot: string) {
  const strict = process.env.MEDUSA_BUNDLE_STRICT === "true"
  const firstCallers = strict ? new Map<string, string>() : undefined
  let conflict: string | undefined
  const resolutions: Record<string, string> = {}
  const reads = new Set<string>()
  const outside = (file: unknown): string | undefined => {
    if (typeof file !== "string" || !path.isAbsolute(file)) {
      return undefined
    }
    const resolved = path.resolve(file)
    return resolved.startsWith(appRoot + path.sep) ? undefined : resolved
  }

  const Module = require("module")
  const resolveFilename = Module._resolveFilename
  Module._resolveFilename = function (
    ...args: [string, NodeModule?, ...unknown[]]
  ) {
    const resolved = resolveFilename.apply(this, args)
    const [request, parent] = args
    if (!request.startsWith(".") && !path.isAbsolute(request)) {
      if (!(request in resolutions)) {
        resolutions[request] = resolved
        firstCallers?.set(request, parent?.filename ?? "<unknown>")
      } else if (
        firstCallers &&
        !conflict &&
        typeof resolutions[request] === "string" &&
        resolutions[request] !== resolved &&
        path.isAbsolute(resolved) &&
        isRequireResolve()
      ) {
        // Static imports can use different copies. An explicit lookup would
        // instead get the first recorded file from the bundle's global table.
        // Validate after collection: optional dependency probes can catch
        // errors thrown directly by the resolver.
        conflict =
          `MEDUSA_BUNDLE_STRICT: ambiguous require.resolve(${describeLookup(request)})` +
          ` from ${describeLookup(parent?.filename ?? "<unknown>")}:` +
          ` resolved to ${describeLookup(resolved)}, but the bundle recorded` +
          ` ${describeLookup(resolutions[request])} for the first caller` +
          ` ${describeLookup(firstCallers.get(request) ?? "<unknown>")}. ` +
          `The bundle uses one lookup per specifier. Align both callers' installations or use distinct package names.`
      }
    }
    return resolved
  }

  const fs = require("fs")
  for (const [target, name] of [
    [fs, "readFileSync"],
    [fs, "readFile"],
    [fs.promises, "readFile"],
  ] as const) {
    const original = target[name]
    target[name] = function (file: unknown, ...rest: unknown[]) {
      const resolved = outside(file)
      if (resolved) {
        reads.add(resolved)
      }
      return original.call(this, file, ...rest)
    }
  }

  function validate() {
    if (conflict) {
      // The recorder must be installed before any framework imports.
      // eslint-disable-next-line @medusajs/use-medusa-error-not-generic-error
      throw new Error(conflict)
    }
  }

  return { resolutions, reads, validate }
}

const diskLookups = recordDiskLookups(process.cwd())
;(global as any).__MEDUSA_DISK_LOOKUPS__ = diskLookups
