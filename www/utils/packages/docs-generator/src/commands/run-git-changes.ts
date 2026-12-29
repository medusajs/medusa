import path from "path"
import DocblockGenerator from "../classes/generators/docblock.js"
import getMonorepoRoot from "../utils/get-monorepo-root.js"
import { GitManager } from "../classes/helpers/git-manager.js"
import { CommonCliOptions } from "../types/index.js"
import OasGenerator from "../classes/generators/oas.js"
import RouteExamplesGenerator from "../classes/generators/route-examples.js"
import EventsGenerator from "../classes/generators/events.js"

export default async function runGitChanges({
  type,
  ...options
}: CommonCliOptions) {
  const monorepoPath = getMonorepoRoot()
  // retrieve the changed files under `packages` in the monorepo root.
  const gitManager = new GitManager()
  let files = await gitManager.getDiffFiles()

  if (!files.length) {
    console.log(`No file changes detected.`)
    return
  }

  console.log(
    `${files.length} files have changed. Running generator on them...`
  )

  files = files.map((filePath) => path.resolve(monorepoPath, filePath))

  if (type === "all" || type === "docs") {
    const docblockGenerator = new DocblockGenerator({
      paths: files,
      ...options,
    })

    await docblockGenerator.run()
  }

  if (type === "all" || type === "oas") {
    const oasGenerator = new OasGenerator({
      paths: files,
      ...options,
    })

    await oasGenerator.run()
  }

  if (type === "all" || type === "route-examples") {
    const routeExamplesGenerator = new RouteExamplesGenerator({
      paths: files,
      ...options,
    })

    await routeExamplesGenerator.run()
  }

  if (type === "all" || type === "events") {
    const eventsGenerator = new EventsGenerator({
      paths: files,
      ...options,
    })

    await eventsGenerator.run()
  }

  console.log(`Finished generating docs for ${files.length} files.`)
}
