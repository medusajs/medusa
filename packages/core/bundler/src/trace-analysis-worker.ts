import { parentPort, workerData } from "worker_threads"
import { createTraceIgnore, type TraceInput } from "./trace"
import type {
  AnalysisRequest,
  AnalysisResponse,
  AnalysisSettings,
} from "./trace-analysis"

// One of the threads analyzeInWorkers sends files to: runs @vercel/nft's
// analyze with a job that answers what analyze asks of the trace's job
const { input, settings } = workerData as {
  input: TraceInput
  settings: AnalysisSettings
}
const analyze = require("@vercel/nft/out/analyze").default
const { CachedFileSystem } = require("@vercel/nft/out/fs")
const fileSystem = new CachedFileSystem({ fileIOConcurrency: 1024 })
const job = {
  ...settings,
  log: false,
  warnings: new Set<Error>(),
  stat: (file: string) => fileSystem.stat(file),
  ignoreFn: createTraceIgnore(input),
}

parentPort!.on("message", async ({ id, file, source }: AnalysisRequest) => {
  // Collected per file: analyses overlap while they wait on stat
  const warnings = new Set<Error>()
  try {
    const { deps, imports, assets, isESM } = await analyze(file, source, {
      ...job,
      warnings,
    })
    parentPort!.postMessage({
      id,
      result: {
        deps: [...deps],
        imports: [...imports],
        assets: [...assets],
        isESM,
      },
      warnings: [...warnings].map((warning) => warning.message),
    } satisfies AnalysisResponse)
  } catch (error) {
    parentPort!.postMessage({
      id,
      error: {
        message: (error as Error)?.message ?? String(error),
        isRangeError: error instanceof RangeError,
      },
      warnings: [...warnings].map((warning) => warning.message),
    } satisfies AnalysisResponse)
  }
})
