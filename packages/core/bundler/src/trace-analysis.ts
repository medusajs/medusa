import { existsSync } from "fs"
import { availableParallelism } from "os"
import path from "path"
import { Worker } from "worker_threads"
import type { TraceInput } from "./trace"

/** What @vercel/nft's `analyze` reads from the trace's job, besides `stat` and `ignoreFn` */
export type AnalysisSettings = {
  analysis: Record<string, unknown>
  base: string
  cwd: string
  ts: boolean
  mixedModules: boolean
}

export type AnalysisRequest = { id: number; file: string; source: string }

export type AnalysisResponse = {
  id: number
  result?: {
    deps: string[]
    imports: string[]
    assets: string[]
    isESM: boolean
  }
  error?: { message: string; isRangeError: boolean }
  warnings: string[]
}

type Analysis = {
  deps: Set<string>
  imports: Set<string>
  assets: Set<string>
  isESM: boolean
}

type Job = AnalysisSettings & { warnings: Set<Error> }

// More threads than this didn't make a dtc-starter trace faster: the walk of
// the graph on the main thread is then what it waits for
const MAX_THREADS = 2

/**
 * Runs `trace` with @vercel/nft's analysis of each file (parsing it and
 * finding what it loads, most of a trace's time) in worker threads. nft walks
 * the graph on this thread as before, so the result is the same. Run from
 * the TypeScript sources (tests), there is no compiled worker: the analysis
 * stays on this thread.
 */
export async function analyzeInWorkers<T>(
  input: TraceInput,
  trace: () => Promise<T>
): Promise<T> {
  const workerFile = path.join(__dirname, "trace-analysis-worker.js")
  const threads = Math.min(MAX_THREADS, availableParallelism() - 1)
  if (!existsSync(workerFile) || threads < 1) {
    return trace()
  }
  // nft calls it through the module's exports object, so replacing the export
  // reaches its calls
  const analyzeModule = require("@vercel/nft/out/analyze")
  const analyzeHere = analyzeModule.default
  const workers: Worker[] = []
  const pending = new Map<
    number,
    {
      resolve: (analysis: Analysis) => void
      reject: (error: Error) => void
      job: Job
    }
  >()
  let failure: Error | undefined
  const fail = (error: Error) => {
    failure ??= error
    for (const { reject } of pending.values()) {
      reject(failure)
    }
    pending.clear()
  }
  let nextId = 0

  analyzeModule.default = (file: string, source: string, job: Job) => {
    if (failure) {
      return Promise.reject(failure)
    }
    if (!workers.length) {
      const settings: AnalysisSettings = {
        analysis: job.analysis,
        base: job.base,
        cwd: job.cwd,
        ts: job.ts,
        mixedModules: job.mixedModules,
      }
      for (let i = 0; i < threads; i++) {
        const worker = new Worker(workerFile, {
          workerData: { input, settings },
        })
        worker.on(
          "message",
          ({ id, result, error, warnings }: AnalysisResponse) => {
            const request = pending.get(id)
            if (!request) {
              return
            }
            pending.delete(id)
            for (const warning of warnings) {
              request.job.warnings.add(new Error(warning))
            }
            if (error) {
              // nft records a RangeError (a file too deep to parse) as a warning
              // and goes on, and fails the trace on any other error
              request.reject(
                error.isRangeError
                  ? new RangeError(error.message)
                  : new Error(error.message)
              )
            } else {
              request.resolve({
                deps: new Set(result!.deps),
                imports: new Set(result!.imports),
                assets: new Set(result!.assets),
                isESM: result!.isESM,
              })
            }
          }
        )
        worker.on("error", fail)
        worker.on("exit", (code) =>
          fail(new Error(`A trace analysis thread stopped (exit code ${code})`))
        )
        workers.push(worker)
      }
    }
    const id = nextId++
    return new Promise<Analysis>((resolve, reject) => {
      pending.set(id, { resolve, reject, job })
      workers[id % threads].postMessage({
        id,
        file,
        source,
      } satisfies AnalysisRequest)
    })
  }

  try {
    return await trace()
  } finally {
    analyzeModule.default = analyzeHere
    for (const worker of workers) {
      worker.removeAllListeners("exit")
    }
    await Promise.all(workers.map((worker) => worker.terminate()))
  }
}
