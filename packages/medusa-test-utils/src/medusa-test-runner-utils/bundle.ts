import path from "path"

/**
 * The directory of the bundled build (`medusa build --bundle`) the suites run
 * against, from `MEDUSA_TEST_BUNDLE`. Jest also needs the `bundle-environment`
 * test environment, the `bundle-resolver` resolver and one worker per test
 * file (see this package's AGENTS.md).
 */
export function getTestBundleDirectory(): string | undefined {
  const directory = process.env.MEDUSA_TEST_BUNDLE
  return directory ? path.resolve(directory) : undefined
}

export function getTestBundleMain(directory: string): string {
  return path.join(directory, "medusa-bundle.main.js")
}
