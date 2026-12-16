import path from "path"

/**
 * Prints what a bundled build contains, from the analysis `medusa build
 * --bundle` wrote next to the bundle. It never loads the app's configuration
 * or container, so it needs no environment.
 */
export default async function bundleAnalyze({
  directory,
  why,
  json,
  limit,
}: {
  directory: string
  /** A package name or part of a file's key to explain */
  why?: string
  json?: boolean
  limit?: number
}) {
  const {
    explainBundle,
    formatExplanation,
    formatSummary,
    readBundleAnalysis,
    summarizeBundle,
  } = await import("@medusajs/bundler")

  try {
    const analysis = readBundleAnalysis(
      path.join(directory, ".medusa", "server")
    )
    const output = why
      ? explainBundle(analysis, why)
      : summarizeBundle(analysis, { limit: limit ?? 20 })
    console.log(
      json
        ? JSON.stringify(output, null, 2)
        : why
          ? formatExplanation(output as ReturnType<typeof explainBundle>)
          : formatSummary(output as ReturnType<typeof summarizeBundle>)
    )
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
}
