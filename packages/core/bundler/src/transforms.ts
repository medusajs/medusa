import { existsSync, readdirSync, readFileSync, statSync } from "fs"
import { readFile } from "fs/promises"
import Module, { createRequire } from "module"
import path from "path"
import { EXTERNAL_PREFIX } from "./constants"
import {
  findNamedPackageRoot,
  findPackageRoot,
  isModulePackage,
  packageNameOf,
  readPackageName,
} from "./packages"
import { BUILD_ONLY_COMMAND_STUB, BUILD_TOOLING } from "./selection"

const LAZY_HELPER = `var __lazyReq = (load) => { let m; const get = () => (m ??= load()); return new Proxy({}, { get: (_, k) => get()[k], has: (_, k) => k in get(), ownKeys: () => Reflect.ownKeys(get()), getOwnPropertyDescriptor: (_, k) => { const d = Reflect.getOwnPropertyDescriptor(get(), k); if (d) d.configurable = true; return d; }, set: (_, k, v) => { get()[k] = v; return true; } }); };`
const LAZY_REQUIRE =
  /^(const|var|let) ([A-Za-z_$][\w$]*) = (__importDefault\(|__importStar\()?require\("([^"]+)"\)\)?;$/gm
const NEVER_LAZY =
  /^(@sentry\/|@opentelemetry\/|@medusajs\/framework$|@medusajs\/framework\/(utils|types)$|reflect-metadata|dotenv|source-map-support)/
const STAR = /^__exportStar\(require\("([^"]+)"\), exports\);$/
const NAMESPACE =
  /^exports\.([A-Za-z_$][\w$]*) = __importStar\(require\("([^"]+)"\)\);$/
const VOID = /^(exports\.[A-Za-z_$][\w$]* = )+void 0;$/
// `require(x)` whose argument isn't a single string literal, and
// `require.resolve(`, as calls (not `.require(` or `typeof require`)
const COMPUTED_REQUIRE =
  /(?<![\w$.])require\s*\((?!\s*(["'])[^"'\\\n]*\1\s*\))/g
const REQUIRE_RESOLVE = /(?<![\w$.])require\.resolve\s*\(/g
// A file declaring its own `require` (a parameter or variable)
const SHADOWED_REQUIRE =
  /function\s*[\w$]*\s*\([^)]*\brequire\b[^)]*\)|\b(?:var|let|const)\s+require\b|\(\s*require\s*(?:,[^)]*)?\)\s*=>/
export const SIDE_EFFECT = /^global(This)?\.[A-Za-z_]+ *(\?\?=|=)/m
// A call made at the top level (compiled TypeScript puts top-level statements
// at column 0), other than the module plumbing TypeScript emits: e.g.
// `OrderChangeProcessing.registerActionType(...)`
const TOP_LEVEL_CALL =
  /^(?!Object\.defineProperty\(exports|exports\.|module\.exports|__exportStar\(|__setModuleDefault\(|__createBinding\(|__decorate\(|__metadata\()(?:\(0, )?[A-Za-z_$][\w$]*(?:\.[\w$]+)*\)?\s*\(/m
// What esbuild compiles into the bundle
const CODE_FILE = /\.(c|m)?(js|ts)x?$|\.json$|\.node$/
const SCOPE_MARKERS = [
  "node_modules",
  "package.json",
  "tsconfig.json",
  "jsconfig.json",
]
const isPathSpecifier = (specifier: string) =>
  /^\.\.?(\/|$)/.test(specifier) || path.isAbsolute(specifier)
const isFile = (file: string) =>
  !!statSync(file, { throwIfNoEntry: false })?.isFile()
const hasCodeExtension = (file: string) =>
  [".tsx", ".ts", ".jsx", ".js"].some((extension) => isFile(file + extension))
// The package's own files only, not its nested dependencies (which aren't
// read at all: they can be most of what is in the folder)
function containsNativeAddon(dir: string): boolean {
  const folders: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.includes("node_modules")) {
      continue
    }
    if (entry.name.endsWith(".node")) {
      return true
    }
    if (entry.isDirectory()) {
      folders.push(path.join(dir, entry.name))
    }
  }
  return folders.some(containsNativeAddon)
}
const ES_MODULE_MARKER =
  'Object.defineProperty(exports, "__esModule", { value: true });'

export function createTransforms({
  outDir,
  entryFile,
  toKey,
  isBuildOnlyCommand,
  external = new Set(),
}: {
  outDir: string
  entryFile: string
  toKey: (file: string) => string
  /** Commands compiled in as a stub (see createBuildOnlyCommandMatcher) */
  isBuildOnlyCommand: (file: string) => boolean
  /** Names of the packages `bundle.external` keeps out of the bundle */
  external?: ReadonlySet<string>
}) {
  const appPrefix = outDir + path.sep
  const isApp = (file: string) =>
    file.startsWith(appPrefix) &&
    !file.includes(`${path.sep}node_modules${path.sep}`)
  const isFirstParty = (file: string) =>
    isApp(file) || !!packageNameOf(file)?.startsWith("@medusajs/")

  const sideEffects = new Map<string, boolean>()
  const hasSideEffects = (file: string): boolean => {
    if (sideEffects.has(file)) {
      return sideEffects.get(file)!
    }
    sideEffects.set(file, false)
    const src = readFileSync(file, "utf8")
    let result = SIDE_EFFECT.test(src) || TOP_LEVEL_CALL.test(src)
    if (!result) {
      const req = createRequire(file)
      for (const match of src.matchAll(new RegExp(STAR.source, "gm"))) {
        try {
          if (hasSideEffects(req.resolve(match[1]))) {
            result = true
            break
          }
        } catch {}
      }
    }
    sideEffects.set(file, result)
    return result
  }

  /**
   * Re-export files (`export * from`, `export * as x from`) become getters
   * requiring each child on first access. Export names are read here, at
   * build time. Children with global side effects still load eagerly.
   */
  const lazyBarrel = (file: string, src: string) => {
    if (!packageNameOf(file)?.startsWith("@medusajs/")) {
      return
    }
    const at = src.indexOf(ES_MODULE_MARKER)
    if (at === -1) {
      return
    }
    const lines = src
      .slice(at + ES_MODULE_MARKER.length)
      .replace(/\/\/# sourceMappingURL=.*$/m, "")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
    if (
      !lines.length ||
      !lines.every((l) => STAR.test(l) || NAMESPACE.test(l) || VOID.test(l)) ||
      !lines.some((l) => STAR.test(l) || NAMESPACE.test(l))
    ) {
      return
    }
    const req = createRequire(file)
    const out = [
      src.slice(0, at + ES_MODULE_MARKER.length),
      "var __has = Object.prototype.hasOwnProperty;",
      "var __d = (k, l) => { if (!__has.call(exports, k)) Object.defineProperty(exports, k, { enumerable: true, configurable: true, get: () => l()[k] }); };",
    ]
    lines.forEach((line, i) => {
      let match: RegExpMatchArray | null
      if ((match = line.match(STAR))) {
        const spec = match[1]
        out.push(
          `var __m${i}; var __l${i} = () => __m${i} ??= require(${JSON.stringify(
            spec
          )});`
        )
        for (const key of Object.keys(req(spec))) {
          if (key !== "default" && key !== "__esModule") {
            out.push(`__d(${JSON.stringify(key)}, __l${i});`)
          }
        }
        if (hasSideEffects(req.resolve(spec))) {
          out.push(`__l${i}();`)
        }
      } else if ((match = line.match(NAMESPACE))) {
        const [, name, spec] = match
        out.push(
          `var __n${i}; Object.defineProperty(exports, ${JSON.stringify(
            name
          )}, { enumerable: true, configurable: true, get: () => __n${i} ??= __importStar(require(${JSON.stringify(
            spec
          )})) });`
        )
        if (hasSideEffects(req.resolve(spec))) {
          out.push(`exports.${name};`)
        }
      }
    })
    return out.join("\n")
  }

  /**
   * In first-party code, top-level `const x = require("...")` becomes a proxy
   * requiring on first access: imports only used later (in functions) no
   * longer evaluate at boot.
   */
  const lazyRequires = (file: string, src: string) => {
    if (
      !isFirstParty(file) ||
      file === path.join(outDir, "instrumentation.js")
    ) {
      return src
    }
    let count = 0
    const out = src.replace(LAZY_REQUIRE, (line, kind, name, wrap, spec) => {
      if (
        Module.isBuiltin(spec) ||
        NEVER_LAZY.test(spec) ||
        // The proxy only stands in for property access: a module that's
        // called, constructed or passed around stays as it is
        !usedOnlyThroughMembers(name, src.replace(line, ""))
      ) {
        return line
      }
      count++
      const load = wrap
        ? `${wrap}require(${JSON.stringify(spec)}))`
        : `require(${JSON.stringify(spec)})`
      return `${kind} ${name} = __lazyReq(() => ${load});`
    })
    return count ? LAZY_HELPER + "\n" + out : src
  }

  // `require` as injected code can call it: a file declaring its own (`const
  // require = createRequire(import.meta.url)`) would read it before it is set
  const injectedRequire = (src: string, filePath: string) =>
    SHADOWED_REQUIRE.test(src)
      ? `globalThis.__medusaRequireFrom(${filePath})`
      : "require"

  /**
   * The bundle is CommonJS, where esbuild compiles `import.meta` to an empty
   * object: `import.meta.url` would be undefined. Resolved from the file's
   * key at run time instead, without `__filename`/`__dirname`, which a file
   * can declare itself (`const __filename = fileURLToPath(import.meta.url)`).
   */
  const keepImportMeta = (file: string, src: string) => {
    if (!src.includes("import.meta")) {
      return src
    }
    const filePath = `globalThis.__medusaKeyToPath(${JSON.stringify(
      toKey(file)
    )})`
    const load = injectedRequire(src, filePath)
    return src.replace(
      /\bimport\.meta\.(url|filename|dirname)(?![\w$])/g,
      (_match, property) =>
        property === "url"
          ? `${load}("url").pathToFileURL(${filePath}).href`
          : property === "filename"
            ? filePath
            : `${load}("path").dirname(${filePath})`
    )
  }

  /**
   * Keep each module's identity: its own __filename/__dirname (resolved for
   * where the bundle runs), the file it's evaluating as for stack-based
   * helpers, and explicit paths for defineFileConfig.
   */
  const keepIdentity = (file: string, src: string) => {
    if (/\b(const|let|var)\s+(__dirname|__filename)\b/.test(src)) {
      return src
    }
    // Requires esbuild can't follow (computed ones, require.resolve) resolve
    // from the file's own location, as they would unbundled. Not in files
    // that bring their own `require` (e.g. browserify-style bundles).
    const ownRequire = SHADOWED_REQUIRE.test(src)
    const header =
      `var __filename = globalThis.__medusaKeyToPath(${JSON.stringify(
        toKey(file)
      )});` +
      ` var __dirname = ${injectedRequire(src, "__filename")}("path").dirname(__filename);` +
      (ownRequire
        ? ""
        : ` var __medusaReq = globalThis.__medusaRequireFrom(__filename);`) +
      ` (globalThis.__MEDUSA_FILE_STACK__ ??= []).push(__filename);\n`
    const footer = `\n;globalThis.__MEDUSA_FILE_STACK__.pop();\n`
    if (!ownRequire) {
      src = src
        .replace(COMPUTED_REQUIRE, "__medusaReq(")
        .replace(REQUIRE_RESOLVE, "__medusaReq.resolve(")
    }
    const strict = src.match(/^\s*(["']use strict["'];?)/)
    let out = strict
      ? src.slice(0, strict[0].length) +
        "\n" +
        header +
        src.slice(strict[0].length)
      : header + src
    out = out.replace(
      /(defineFileConfig\)?\s*\(\s*\{)/g,
      "$1 path: __filename,"
    )
    if (file.endsWith(`${path.sep}get-caller-file-path.js`)) {
      const rewritten = out.replace(
        /function getCallerFilePath\(position = 2\) \{/,
        "$& const __stack = globalThis.__MEDUSA_FILE_STACK__; if (position === 2 && __stack && __stack.length) { return __stack[__stack.length - 1]; }"
      )
      // Without this rewrite, files that define workflows or file configs
      // would resolve their own path wrongly in the bundle: fail the build
      // rather than ship that
      if (rewritten === out && packageNameOf(file) === "@medusajs/utils") {
        throw new Error(
          `Unable to bundle the backend: "function getCallerFilePath(position = 2) {" was not found in ${file}. The bundler rewrites it to resolve callers from the bundle; update createTransforms in transforms.ts to match the compiled output.`
        )
      }
      out = rewritten
    }
    return out + footer
  }

  const nativePackages = new Map<string, boolean>()
  const hasNativeAddon = (dir: string): boolean => {
    if (nativePackages.has(dir)) {
      return nativePackages.get(dir)!
    }
    let found = false
    try {
      found = containsNativeAddon(dir)
    } catch {}
    nativePackages.set(dir, found)
    return found
  }
  // Whether an import by path names a file esbuild compiles in, looked up in
  // esbuild's order: the file itself, the first one found by adding an
  // extension (.tsx, .ts, .jsx, .js, then .css and .json), then the index
  // file of a folder that isn't a package. Anything else (a missing file, a
  // folder with a package.json, a .css or extensionless .json file) is for
  // esbuild to say.
  const codeFiles = new Map<string, boolean>()
  const resolvesToCodeFile = (target: string): boolean => {
    let result = codeFiles.get(target)
    if (result === undefined) {
      const stat = statSync(target, { throwIfNoEntry: false })
      result = stat?.isFile()
        ? CODE_FILE.test(target)
        : hasCodeExtension(target) ||
          (!!stat?.isDirectory() &&
            !isFile(target + ".css") &&
            !isFile(target + ".json") &&
            !isFile(path.join(target, "package.json")) &&
            hasCodeExtension(path.join(target, "index")))
      codeFiles.set(target, result)
    }
    return result
  }
  // The closest directory that changes how a package name resolves: one with
  // a node_modules folder, a package.json (its "imports") or a tsconfig (its
  // "paths"). Every directory below it, up to the next such one, resolves a
  // package name the same way.
  const scopes = new Map<string, string>()
  const resolutionScope = (dir: string): string => {
    let scope = scopes.get(dir)
    if (scope === undefined) {
      const parent = path.dirname(dir)
      scope =
        parent === dir ||
        SCOPE_MARKERS.some((name) => existsSync(path.join(dir, name)))
          ? dir
          : resolutionScope(parent)
      scopes.set(dir, scope)
    }
    return scope
  }
  // The build resolves many of the same imports: each is resolved by esbuild
  // once
  const resolved = new Map<string, Promise<any>>()
  const transformSource = async (file: string) => {
    if (isBuildOnlyCommand(file)) {
      return BUILD_ONLY_COMMAND_STUB
    }
    // A shebang means nothing inside a bundle
    let src = (await readFile(file, "utf8")).replace(/^#![^\n]*\n/, "\n")
    src = lazyBarrel(file, src) ?? src
    src = lazyRequires(file, src)
    return keepImportMeta(file, keepIdentity(file, src))
  }

  const vendorRoots = new Set<string>()
  // The root of a package `bundle.external` names, whichever installed copy
  const externalRootOf = (file: string): string | undefined => {
    const root = external.size ? findNamedPackageRoot(file) : null
    return root && external.has(readPackageName(root)!) ? root : undefined
  }
  // Where a file of a package copied next to the bundle (`vendorPackages`) is
  // loaded from: its installed path in node_modules, or the copy by name of a
  // package installed elsewhere
  const externalKey = (root: string, file: string) => {
    const key = toKey(file)
    return `${EXTERNAL_PREFIX}${
      key.startsWith("nm:")
        ? key
        : `nm:${readPackageName(root)}/${path
            .relative(root, file)
            .split(path.sep)
            .join("/")}`
    }`
  }

  return {
    vendorRoots,
    /**
     * Resolves imports for the build: what can't be bundled (native addons,
     * build tooling, files that aren't code) stays external.
     */
    externals: () => ({
      name: "medusa-externals",
      setup(build: any) {
        build.onResolve({ filter: /.*/ }, async (args: any) => {
          if (args.pluginData?.skip || args.kind === "entry-point") {
            return
          }
          if (args.path.endsWith(".node")) {
            return { path: args.path, external: true }
          }
          // Node's own modules are never bundled
          if (Module.isBuiltin(args.path)) {
            return { path: args.path, external: true }
          }
          // Asking esbuild to resolve an import from here costs far more than
          // the resolution itself, and a build has tens of thousands of them.
          // An import by path of a file that is there (most of them) is
          // decided from the path alone and left to esbuild to resolve on its
          // own. Not in a `"type": "module"` package: esbuild then knows the
          // file is an ES module for Node and compiles its imports of
          // CommonJS modules differently than for a path returned from here.
          if (isPathSpecifier(args.path) && !/[\\/]$/.test(args.path)) {
            const target = path.resolve(args.resolveDir, args.path)
            const root = findPackageRoot(target)
            if (
              !(root && isModulePackage(root)) &&
              resolvesToCodeFile(target)
            ) {
              const packageName = root ? readPackageName(root) : undefined
              // Resolved below, to name the file it is loaded as
              const isExternal = !!externalRootOf(target)
              if (
                !isExternal &&
                packageName &&
                BUILD_TOOLING.test(packageName)
              ) {
                return { path: args.path, external: true }
              }
              if (
                !isExternal &&
                (!root || isApp(target) || !hasNativeAddon(root))
              ) {
                // esbuild reads a `*` in an import as a pattern and can't
                // resolve the file itself (a route folder named `*`)
                return args.path.includes("*") && isFile(target)
                  ? { path: target }
                  : undefined
              }
            }
          }
          // A package resolves to the same file from every directory that
          // looks it up in the same place: resolved once for all of them
          const cacheKey = `${args.kind}\0${
            isPathSpecifier(args.path)
              ? args.resolveDir
              : resolutionScope(args.resolveDir)
          }\0${args.path}`
          let resolving = resolved.get(cacheKey)
          if (!resolving) {
            resolving = build.resolve(args.path, {
              kind: args.kind,
              resolveDir: args.resolveDir,
              importer: args.importer,
              pluginData: { skip: true },
            }) as Promise<any>
            resolved.set(cacheKey, resolving)
          }
          const result = await resolving
          // Not installed at build time (optional dependencies, unused
          // drivers): leave the require as is
          if (result.errors.length) {
            return { path: args.path, external: true }
          }
          // A package named in `bundle.external`, even build tooling: copied
          // next to the bundle and loaded from there
          const externalRoot = externalRootOf(result.path)
          if (externalRoot) {
            vendorRoots.add(externalRoot)
            return {
              path: externalKey(externalRoot, result.path),
              external: true,
            }
          }
          // Files that aren't code (e.g. a package requiring an .html file)
          // can't be compiled in: left as runtime requires, of the traced
          // files copied next to the bundle
          if (!CODE_FILE.test(result.path)) {
            return { path: args.path, external: true }
          }
          // Build tooling (Vite and friends) is only used by the admin's dev
          // server and build, never when serving: left out entirely
          if (BUILD_TOOLING.test(args.path)) {
            return { path: args.path, external: true }
          }
          // Packages shipping native addons can't be bundled: they're copied
          // next to the bundle and loaded from there
          const root = findPackageRoot(result.path)
          const packageName = root ? readPackageName(root) : undefined
          if (packageName && BUILD_TOOLING.test(packageName)) {
            return { path: args.path, external: true }
          }
          if (root && !isApp(result.path) && hasNativeAddon(root)) {
            if (packageName) {
              vendorRoots.add(root)
              return {
                path: externalKey(root, result.path),
                external: true,
              }
            }
          }
          // Returning a resolved path loses the file's tsconfig JSX settings.
          // Let esbuild resolve JSX itself so it uses the package's runtime.
          if (/\.[jt]sx$/.test(result.path)) {
            return
          }
          return result
        })
      },
    }),
    sources: {
      name: "medusa-sources",
      setup(build: any) {
        // TypeScript and JSX sources (e.g. a workspace package pointing at
        // them) are left to esbuild, except the ones that use import.meta
        build.onLoad({ filter: /\.([cm]?ts|tsx|jsx)$/ }, async (args: any) => {
          const src = await readFile(args.path, "utf8")
          if (!src.includes("import.meta")) {
            return
          }
          const extension = path.extname(args.path)
          return {
            contents: keepImportMeta(args.path, src),
            loader:
              extension === ".tsx"
                ? "tsx"
                : extension === ".jsx"
                  ? "jsx"
                  : "ts",
            resolveDir: path.dirname(args.path),
          }
        })
        build.onLoad({ filter: /\.(c|m)?js$/ }, async (args: any) => {
          if (args.path === entryFile) {
            return
          }
          return {
            contents: await transformSource(args.path),
            loader: "js",
            resolveDir: path.dirname(args.path),
          }
        })
      },
    },
  }
}

/**
 * Whether every use of a binding is a property access (`x.y`, `x?.y`,
 * `x[y]`), so a lazy proxy for it behaves exactly like the value. Matches in
 * strings or comments only make this stricter.
 */
export function usedOnlyThroughMembers(name: string, src: string): boolean {
  const escaped = name.replace(/\$/g, "\\$")
  for (const match of src.matchAll(
    new RegExp(`(?<![\\w$.])${escaped}(?![\\w$])`, "g")
  )) {
    const after = src.slice(match.index! + name.length).trimStart()
    if (!/^(\?\.(?!\()|\.|\[)/.test(after)) {
      return false
    }
  }
  return true
}

/**
 * An `import.meta` left after the transform (e.g. `import.meta.resolve`) is
 * an empty object in the CommonJS bundle: warns for each file esbuild says so.
 */
export function warnEmptyImportMeta(
  warnings: any[] | undefined,
  logger: { warn: (message: string) => void }
) {
  for (const warning of warnings ?? []) {
    if (warning.id === "empty-import-meta") {
      const file = warning.location?.file
      logger.warn(
        `import.meta is empty in the bundle${
          file ? ` (${file})` : ""
        }: only import.meta.url, filename and dirname are supported (import.meta.resolve, for one, is not).`
      )
    }
  }
}
