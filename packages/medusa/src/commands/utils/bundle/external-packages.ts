/**
 * The packages a bundled build keeps out of the bundle: `bundle.external`
 * from the configuration, then the comma-separated names of
 * `MEDUSA_BUILD_BUNDLE_EXTERNAL`, so a platform can add packages without
 * changing the project (like `MEDUSA_BUILD_BUNDLE` turns bundling on).
 */
export function externalPackages(
  configured: string[] | undefined,
  env: Record<string, string | undefined> = process.env
): string[] {
  const fromEnvironment = (env.MEDUSA_BUILD_BUNDLE_EXTERNAL ?? "")
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean)
  return [...new Set([...(configured ?? []), ...fromEnvironment])]
}
