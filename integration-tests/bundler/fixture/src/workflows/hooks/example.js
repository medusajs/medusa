const fs = require("node:fs")
const { exampleWorkflow } = require("../example")

exampleWorkflow.hooks.exampleFinished(async ({ id }) => {
  fs.appendFileSync(process.env.HOOK_LOG, `${id}\n`)
})
