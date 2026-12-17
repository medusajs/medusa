const fs = require("node:fs")

exports.default = async function onExample({ event }) {
  fs.appendFileSync(
    process.env.EVENT_LOG,
    `${process.env.MEDUSA_WORKER_MODE}:${event.data.id}\n`
  )
}

exports.config = { event: "fixture.rewarded" }
