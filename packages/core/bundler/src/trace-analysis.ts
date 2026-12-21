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

type AnalyzeFunction = (
  file: string,
  source: string,
  job: Job
) => Promise<Analysis>

// More threads than this didn't make a dtc-starter trace faster: the walk of
// the graph on the main thread is then what it waits for
const MAX_THREADS = 2

const warnOneThreadFallback = (reason: string) =>
  console.warn(`Tracing the bundle's files on one thread: ${reason}`)

/**
 * Runs `trace` with @vercel/nft's analysis of each file (parsing it and
 * finding what it loads, most of a trace's time) in worker threads. nft walks
 * the graph on this thread as before, so the result is the same. Run from
 * the TypeScript sources (tests), there is no compiled worker: the analysis
 * stays on this thread.
 *
 * It replaces an nft internal. When nft no longer has it where it was, or a
 * thread fails, the analysis goes on on this thread and a warning says why:
 * the trace is slower, not wrong.
 */
export async function analyzeInWorkers<T>(
  input: TraceInput,
  trace: () => Promise<T>
): Promise<T> {
  const workerFile = path.join(__dirname, "trace-analysis-worker.js")
  const availableThreads = Math.min(MAX_THREADS, availableParallelism() - 1)
  if (!existsSync(workerFile) || availableThreads < 1) {
    return trace()
  }
  let analyzeModule: { default: AnalyzeFunction }
  try {
    analyzeModule = require("@vercel/nft/out/analyze")
  } catch (error) {
    warnOneThreadFallback(`unable to load @vercel/nft's analyze (${error})`)
    return trace()
  }
  const analyzeHere = analyzeModule?.default
  if (typeof analyzeHere !== "function") {
    warnOneThreadFallback("@vercel/nft's analyze module has no default export")
    return trace()
  }

  const workers: Worker[] = []
  const pending = new Map<
    number,
    {
      resolve: (analysis: Analysis) => void
      reject: (error: Error) => void
      file: string
      source: string
      job: Job
    }
  >()
  let failed = false
  // Whatever stops a thread, what it was given is analyzed here, as is
  // everything after
  const fallBack = (reason: string) => {
    if (failed) {
      return
    }
    failed = true
    warnOneThreadFallback(reason)
    for (const { resolve, reject, file, source, job } of pending.values()) {
      analyzeHere(file, source, job).then(resolve, reject)
    }
    pending.clear()
  }
  let nextId = 0

  // nft calls it through the module's exports object, so replacing the export
  // reaches its calls
  const analyzeElsewhere: AnalyzeFunction = (file, source, job) => {
    if (failed) {
      return analyzeHere(file, source, job)
    }
    if (!workers.length) {
      const settings: AnalysisSettings = {
        analysis: job.analysis,
        base: job.base,
        cwd: job.cwd,
        ts: job.ts,
        mixedModules: job.mixedModules,
      }
      for (let i = 0; i < availableThreads; i++) {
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
        worker.on("error", (error) =>
          fallBack(`a thread failed (${error?.message ?? error})`)
        )
        worker.on("exit", (code) =>
          fallBack(`a thread stopped (exit code ${code})`)
        )
        workers.push(worker)
      }
    }
    const id = nextId++
    return new Promise<Analysis>((resolve, reject) => {
      pending.set(id, { resolve, reject, file, source, job })
      workers[id % availableThreads].postMessage({
        id,
        file,
        source,
      } satisfies AnalysisRequest)
    })
  }
  try {
    analyzeModule.default = analyzeElsewhere
  } catch {
    // An ES module's exports can't be assigned
  }
  if (analyzeModule.default !== analyzeElsewhere) {
    warnOneThreadFallback("unable to replace @vercel/nft's analyze")
    return trace()
  }

  try {
    const result = await trace()
    if (!workers.length && !failed && input.entries.length) {
      warnOneThreadFallback("@vercel/nft no longer calls its analyze export")
    }
    return result
  } finally {
    analyzeModule.default = analyzeHere
    for (const worker of workers) {
      worker.removeAllListeners("exit")
      // The trace is over: nothing is left to fall back for, but an error
      // without a listener would still end the process
      worker.removeAllListeners("error")
      worker.on("error", () => {})
    }
    await Promise.all(workers.map((worker) => worker.terminate()))
  }
}
