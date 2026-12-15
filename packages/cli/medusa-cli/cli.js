#!/usr/bin/env node

function getTsNodeCompiler() {
  const paths = [process.cwd()]
  if (
    parseInt(require(require.resolve("typescript", { paths })).version, 10) < 7
  ) {
    return
  }

  try {
    return require.resolve("@typescript/typescript6", { paths })
  } catch {
    const error = new Error(
      'TypeScript 7 has no compiler API for ts-node to use. Install "@typescript/typescript6" as a dev dependency to load TypeScript files.'
    )
    error.code = "TS6_COMPILER_MISSING"
    throw error
  }
}

/**
 * In a bundled build (`medusa build --bundle`), `medusa start` and the
 * `medusa db:migrate` commands run the bundle straight away: loading TypeScript support
 * and the CLI first would undo much of the bundle's startup gain. The bundle's
 * launcher parses the same arguments; anything it doesn't support goes through
 * the full CLI.
 */
const BUNDLE_FLAGS = require("./bundle-flags")

const runsFromBundle = (() => {
  const [command, ...rest] = process.argv.slice(2)
  const flags = BUNDLE_FLAGS[command]
  if (!flags) {
    return false
  }
  if (rest.some((arg) => arg.startsWith("-") && !flags.includes(arg.split("=")[0]))) {
    return false
  }

  const fs = require("fs")
  const bundle = require("path").resolve("medusa-bundle.js")
  if (!fs.existsSync(bundle)) {
    return false
  }
  // Only a bundle written by `medusa build --bundle` (see its first line)
  const marker = "/* @medusajs/medusa bundle */"
  const head = Buffer.alloc(marker.length)
  try {
    const fd = fs.openSync(bundle, "r")
    try {
      fs.readSync(fd, head, 0, marker.length, 0)
    } finally {
      fs.closeSync(fd)
    }
  } catch {
    // Not a readable file: run the command as usual
    return false
  }
  return head.toString("utf8") === marker
})()

if (runsFromBundle) {
  require(require("path").resolve("medusa-bundle.js"))
} else {
  try {
    const tsNode = require("ts-node")
    if (process.env.MEDUSA_HMR_ENABLED === "true") {
      // In HMR dev mode, skip full type-checking and prefer SWC (~0.1ms/file)
      // when installed so every reload transpiles almost instantaneously.
      let registeredWithSwc = false
      try {
        require.resolve("@swc/core", { paths: [process.cwd(), __dirname] })
        tsNode.register({ transpileOnly: true, swc: true })
        registeredWithSwc = true
      } catch {
        // @swc/core not installed or incompatible tsconfig; fall back to transpileOnly
      }
      if (!registeredWithSwc) {
        tsNode.register({
          compiler: getTsNodeCompiler(),
          transpileOnly: true,
        })
      }
    } else {
      tsNode.register({ compiler: getTsNodeCompiler() })
    }
    require("tsconfig-paths").register({})
  } catch (e) {
    const isProduction = process.env.NODE_ENV === "production"
    if (!isProduction) {
      if (e.code === "TS6_COMPILER_MISSING") {
        console.error(e.message)
        process.exit(1)
      }
      console.warn(
        "ts-node cannot be loaded and used, if you are running in production don't forget to set your NODE_ENV to production"
      )
      console.warn(e)
    }
  }
  require("dotenv").config({ quiet: true })
  require("./dist/index.js")
}
