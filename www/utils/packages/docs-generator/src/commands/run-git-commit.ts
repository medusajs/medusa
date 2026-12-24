import filterFiles from "../utils/filter-files.js"
import path from "path"
import getMonorepoRoot from "../utils/get-monorepo-root.js"
import DocblockGenerator from "../classes/generators/docblock.js"
import OasGenerator from "../classes/generators/oas.js"
import { CommonCliOptions } from "../types/index.js"
import { GitManager } from "../classes/helpers/git-manager.js"
import RouteExamplesGenerator from "../classes/generators/route-examples.js"
import EventsGenerator from "../classes/generators/events.js"

export default async function (
  commitSha: string,
  { type, ...options }: CommonCliOptions
) {
  const monorepoPath = getMonorepoRoot()
  // retrieve the files changed in the commit
  const gitManager = new GitManager()

  const files = await gitManager.getCommitFiles(commitSha)

  // filter changed files
  let filteredFiles = filterFiles(files?.map((file) => file.filename) || [])

  if (!filteredFiles.length) {
    console.log("No applicable files changed. Canceling...")
    return
  }

  console.log(
    `${filteredFiles.length} files have changed. Running generator on them...`
  )

  filteredFiles = filteredFiles.map((filePath) =>
    path.resolve(monorepoPath, filePath)
  )

  // generate docblocks for each of the files.
  if (type === "all" || type === "docs") {
    const docblockGenerator = new DocblockGenerator({
      paths: filteredFiles,
      ...options,
    })

    await docblockGenerator.run()
  }

  if (type === "all" || type === "oas") {
    const oasGenerator = new OasGenerator({
      paths: filteredFiles,
      ...options,
    })

    await oasGenerator.run()
  }

  if (type === "all" || type === "route-examples") {
    const routeExamplesGenerator = new RouteExamplesGenerator({
      paths: filteredFiles,
      ...options,
    })

    await routeExamplesGenerator.run()
  }

  if (type === "all" || type === "events") {
    const eventsGenerator = new EventsGenerator({
      paths: filteredFiles,
      ...options,
    })

    await eventsGenerator.run()
  }

  console.log(`Finished generating docs for ${filteredFiles.length} files.`)
}
