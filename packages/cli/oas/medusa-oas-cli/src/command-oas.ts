import { compileErrors, parse, validate } from "@readme/openapi-parser"
import { Command, Option, OptionValues } from "commander"
import { lstat, mkdir, writeFile } from "fs/promises"
import { OpenAPIObject } from "openapi3-ts/oas30"
import * as path from "path"
import swaggerInline from "swagger-inline"
import { combineOAS } from "./utils/combine-oas"
import {
  mergeBaseIntoOAS,
  mergePathsAndSchemasIntoOAS,
} from "./utils/merge-oas"
import { isFile } from "./utils/fs-utils"

/**
 * Constants
 */
// Medusa core package directory
const medusaPackagePath = path.dirname(require.resolve("@medusajs/medusa"))
const basePath = path.resolve(__dirname, "../")

/**
 * CLI Command declaration
 */
export const commandName = "oas"
export const commandDescription =
  "Compile full OAS from swagger-inline compliant JSDoc."

export const commandOptions: Option[] = [
  new Option("-t, --type <type>", "API type to compile.")
    .choices(["admin", "store", "combined"])
    .makeOptionMandatory(),
  new Option(
    "-o, --out-dir <outDir>",
    "Destination directory to output generated OAS files."
  ).default(process.cwd()),
  new Option("-D, --dry-run", "Do not output files."),
  new Option(
    "-p, --paths <paths...>",
    "Additional paths to crawl for OAS JSDoc."
  ),
  new Option(
    "-b, --base <base>",
    "Custom base OAS file to use for swagger-inline."
  ),
  new Option("-F, --force", "Ignore OAS validation and output OAS files."),
  new Option(
    "--local",
    "Generate OAS from local files rather than public OAS. This is useful for generating references in the Medusa monorepo."
  ),
]

export function getCommand() {
  const command = new Command(commandName)
  command.description(commandDescription)
  for (const opt of commandOptions) {
    command.addOption(opt)
  }
  command.action(async (options) => await execute(options))
  command.showHelpAfterError(true)
  return command
}

/**
 * Main
 */
export async function execute(cliParams: OptionValues) {
  /**
   * Process CLI options
   */
  const dryRun = !!cliParams.dryRun
  const force = !!cliParams.force
  const v2 = !!cliParams.v2
  const local = !!cliParams.local

  const apiType: ApiType = cliParams.type

  const outDir = path.resolve(cliParams.outDir)

  const additionalPaths = (cliParams.paths ?? []).map((additionalPath) =>
    path.resolve(additionalPath)
  )
  for (const additionalPath of additionalPaths) {
    if (!(await isDirectory(additionalPath))) {
      throw new Error(`--paths must be a directory - ${additionalPath}`)
    }
  }

  const baseFile = cliParams.base ? path.resolve(cliParams.base) : undefined
  if (baseFile) {
    if (!(await isFile(cliParams.base))) {
      throw new Error(`--base must be a file - ${baseFile}`)
    }
  }

  /**
   * Command execution
   */
  if (!dryRun) {
    await mkdir(outDir, { recursive: true })
  }

  let oas: OpenAPIObject
  let fallbackOAS: OpenAPIObject | undefined
  console.log(`🟣 Generating OAS - ${apiType}`)

  const getOAS = async (type: ApiType) => {
    if (local) {
      return await getOASFromCodebase(type)
    }
    const publicOAS = await getPublicOas(type)
    if (publicOAS.isFallback) {
      fallbackOAS = publicOAS.oas
    }
    return publicOAS.oas
  }

  if (apiType === "combined") {
    const adminOAS = await getOAS("admin")
    const storeOAS = await getOAS("store")
    oas = await combineOAS(adminOAS, storeOAS)
  } else {
    oas = await getOAS(apiType)
  }

  if (additionalPaths.length || baseFile) {
    const customOAS = await getOASFromPaths(additionalPaths, baseFile)
    if (baseFile) {
      mergeBaseIntoOAS(oas, customOAS)
    }
    if (additionalPaths.length) {
      mergePathsAndSchemasIntoOAS(oas, customOAS)
    }
  }

  setMedusaVersion(
    oas,
    fallbackOAS ? fallbackOAS.info?.version : getInstalledMedusaVersion()
  )

  await validateOAS(oas, apiType, force)
  if (dryRun) {
    console.log(`⚫️ Dry run - no files generated`)
    return
  }
  await exportOASToJSON(oas, apiType, outDir)
}

/**
 * Methods
 */
async function getOASFromCodebase(apiType: ApiType): Promise<OpenAPIObject> {
  /**
   * OAS output directory
   */
  const oasOutputPath = path.resolve(
    __dirname,
    "..",
    "..",
    "..",
    "..",
    "..",
    "www",
    "utils",
    "generated",
    "oas-output"
  )
  const gen = await swaggerInline(
    [
      path.resolve(oasOutputPath, "operations", apiType),
      path.resolve(oasOutputPath, "schemas"),
      // We currently load error schemas from here. If we change
      // that in the future, we should change the path.
      path.resolve(medusaPackagePath, "dist", "utils/middlewares"),
    ],
    {
      base: path.resolve(oasOutputPath, "base", `${apiType}.oas.base.yaml`),
      format: ".json",
    }
  )
  return (await parse(JSON.parse(gen))) as OpenAPIObject
}

/**
 * Downloads the public OAS of the installed `@medusajs/medusa` version, so
 * that its content matches the version set by `setMedusaVersion`. Falls back
 * to the latest public OAS only if no spec is published for that version
 * (404). Other download errors are thrown.
 */
async function getPublicOas(
  apiType: ApiType
): Promise<{ oas: OpenAPIObject; isFallback: boolean }> {
  const url = `https://docs.medusajs.com/api/download/${apiType}`
  const medusaVersion = getInstalledMedusaVersion()

  if (medusaVersion) {
    try {
      return {
        oas: (await parse(
          `${url}?version=${encodeURIComponent(medusaVersion)}`
        )) as OpenAPIObject,
        isFallback: false,
      }
    } catch (err) {
      if (!/HTTP ERROR 404\b/.test(err?.message ?? "")) {
        throw err
      }
      console.warn(
        `🟠 No public OAS is published for version ${medusaVersion} - ${apiType}. Falling back to the latest public OAS.`
      )
    }
  }

  return {
    oas: (await parse(url)) as OpenAPIObject,
    isFallback: !!medusaVersion,
  }
}

async function getOASFromPaths(
  additionalPaths: string[] = [],
  customBaseFile?: string
): Promise<OpenAPIObject> {
  console.log(`🔵 Gathering custom OAS`)
  const gen = await swaggerInline(
    additionalPaths.map((additionalPath) => {
      return additionalPath.replace(/\\/g, "/")
    }),
    {
      base:
        customBaseFile ??
        path.resolve(basePath, "oas", "default.oas.base.yaml"),
      format: ".json",
      logger: (log) => {
        console.log(log)
      },
    }
  )
  return (await parse(JSON.parse(gen))) as OpenAPIObject
}

/**
 * Sets `info.version` to the Medusa version the document describes: the
 * installed `@medusajs/medusa` version, or the version of the latest public
 * OAS when falling back to it. The version in the base OAS files is a static
 * placeholder, which is why it's overridden here.
 */
function setMedusaVersion(
  oas: OpenAPIObject,
  medusaVersion: string | undefined
): void {
  if (!medusaVersion) {
    return
  }

  oas.info = {
    ...oas.info,
    version: medusaVersion,
  }
  console.log(`🔵 Set OAS version to ${medusaVersion}`)
}

function getInstalledMedusaVersion(): string | undefined {
  try {
    return require("@medusajs/medusa/package.json").version
  } catch {
    // the package can't be resolved
    return undefined
  }
}

async function validateOAS(
  oas: OpenAPIObject,
  apiType: ApiType,
  force = false
): Promise<void> {
  try {
    const result = await validate(JSON.parse(JSON.stringify(oas)))
    if (!result.valid) {
      throw new Error(compileErrors(result))
    }
    console.log(`🟢 Valid OAS - ${apiType}`)
  } catch (err) {
    console.error(`🔴 Invalid OAS - ${apiType}`, err)
    if (!force) {
      process.exit(1)
    }
  }
}

async function exportOASToJSON(
  oas: OpenAPIObject,
  apiType: ApiType,
  targetDir: string
): Promise<void> {
  const json = JSON.stringify(oas, null, 2)
  const filePath = path.resolve(targetDir, `${apiType}.oas.json`)
  await writeFile(filePath, json)
  console.log(`⚫️ Exported OAS - ${apiType} - ${filePath}`)
}

async function isDirectory(dirPath: string): Promise<boolean> {
  try {
    return (await lstat(path.resolve(dirPath))).isDirectory()
  } catch (err) {
    console.log(err)
    return false
  }
}
