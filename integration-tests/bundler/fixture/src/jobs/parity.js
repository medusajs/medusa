const fs = require("node:fs")

exports.config = {
  name: "fixture-once",
  schedule: { interval: 200, numberOfExecutions: 1 },
}

exports.default = async function runOnce(container) {
  container.resolve("event_bus")
  fs.appendFileSync(process.env.JOB_LOG, "ran\n")
}
