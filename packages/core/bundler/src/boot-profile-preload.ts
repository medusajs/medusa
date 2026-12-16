/**
 * Loaded with `node --require` before the bundle: profiles the CPU until the
 * process exits and writes the profile to MEDUSA_BUNDLE_BOOT_PROFILE, for
 * `medusa bundle:analyze --boot`. Plain CommonJS with no imports besides
 * Node's: it runs before anything else and is never bundled. Does nothing
 * when the variable is not set.
 */
const profilePath = process.env.MEDUSA_BUNDLE_BOOT_PROFILE

if (profilePath) {
  const inspector = require("node:inspector")
  const { writeFileSync } = require("node:fs")
  const session = new inspector.Session()
  session.connect()
  session.post("Profiler.enable")
  // 200 microseconds: boot is about a second and the default is too coarse
  session.post("Profiler.setSamplingInterval", { interval: 200 })
  session.post("Profiler.start")

  let stopped = false
  // The callback of a session on the same thread runs synchronously, which is
  // all an exit handler can wait for
  process.on("exit", () => {
    if (stopped) {
      return
    }
    stopped = true
    session.post("Profiler.stop", (error: Error | null, result: any) => {
      if (!error && result?.profile) {
        writeFileSync(profilePath, JSON.stringify(result.profile))
      }
    })
  })
}

export {}
