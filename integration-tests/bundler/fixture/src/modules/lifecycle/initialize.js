// A bare side-effect import must run before the module loader.
if (process.env.LIFECYCLE_LOG) {
  require("node:fs").appendFileSync(process.env.LIFECYCLE_LOG, "initialize\n")
}
