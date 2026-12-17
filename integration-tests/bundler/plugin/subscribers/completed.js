const { Modules } = require("@medusajs/framework/utils")

exports.config = {
  event: "fixture.rewarded",
  context: { subscriberId: "fixture-plugin-completed" },
}

exports.default = async function completed({ event, container }) {
  // No direct import: the installed plugin must register the workflow.
  await container
    .resolve(Modules.WORKFLOW_ENGINE)
    .run("fixture-plugin-delivery", {
      input: event.data,
    })
}
