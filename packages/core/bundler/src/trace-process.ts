import { traceFiles, type TraceInput } from "./trace"

// The file trace as a process of its own, run next to esbuild (see startTrace)
process.once("message", (input: TraceInput) => {
  traceFiles(input).then(
    (trace) => process.send!({ trace }, () => process.exit(0)),
    (error) =>
      process.send!({ error: error?.stack ?? String(error) }, () =>
        process.exit(1)
      )
  )
})
