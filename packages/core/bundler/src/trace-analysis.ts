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

const WORKER_FILE = path.join(__dirname, "trace-analysis-worker.js")

function startAnalysisThreads(
  count: number,
  workerData: { input: TraceInput; settings: AnalysisSettings },
  onResponse: (response: AnalysisResponse) => void,
  onFailure: (error: Error) => void
): Worker[] {
  return Array.from({ length: count }, () => {
    const worker = new Worker(WORKER_FILE, { workerData })
    worker.on("message", onResponse)
    worker.on("error", (error) =>
      onFailure(
        new Error(`A trace analysis thread failed: ${error?.message ?? error}`)
      )
    )
    worker.on("exit", (code) =>
      onFailure(
        new Error(`A trace analysis thread stopped (exit code ${code})`)
      )
    )
    return worker
  })
}

/**
 * Runs `trace` with @vercel/nft's analysis of each file (parsing it and
 * finding what it loads, most of a trace's time) in worker threads. nft walks
 * the graph on this thread as before, so the result is the same. Run from
 * the TypeScript sources (tests), there is no compiled worker: the analysis
 * stays on this thread.
 *
 * It replaces an nft internal, which is why @vercel/nft is pinned. A thread
 * that fails fails the trace: the files it was given would otherwise never be
 * answered.
 */
export async function analyzeInWorkers<T>(
  input: TraceInput,
  trace: () => Promise<T>
): Promise<T> {
  const availableThreads = Math.min(MAX_THREADS, availableParallelism() - 1)
  if (!existsSync(WORKER_FILE) || availableThreads < 1) {
    return trace()
  }
  const analyzeModule: {
    default: AnalyzeFunction
  } = require("@vercel/nft/out/analyze")
  const defaultAnalyze = analyzeModule.default

  let workers: Worker[] = []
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
  const answer = ({ id, result, error, warnings }: AnalysisResponse) => {
    const request = pending.get(id)
    if (!request) {
      return
    }
    pending.delete(id)
    for (const warning of warnings) {
      request.job.warnings.add(new Error(warning))
    }
    if (error) {
      // nft records a RangeError (a file too deep to parse) as a warning and
      // goes on, and fails the trace on any other error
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
  let nextId = 0

  // nft calls it through the module's exports object, so replacing the export
  // reaches its calls
  const multiThreadedAnalyze: AnalyzeFunction = (file, source, job) => {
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
      workers = startAnalysisThreads(
        availableThreads,
        { input, settings },
        answer,
        fail
      )
    }
    const id = nextId++
    return new Promise<Analysis>((resolve, reject) => {
      pending.set(id, { resolve, reject, job })
      workers[id % availableThreads].postMessage({
        id,
        file,
        source,
      } satisfies AnalysisRequest)
    })
  }
  analyzeModule.default = multiThreadedAnalyze

  try {
    const result = await trace()
    if (!workers.length && input.entries.length) {
      // The trace is right, but ran on one thread
      console.warn(
        "Tracing the bundle's files on one thread: @vercel/nft no longer calls its analyze export"
      )
    }
    return result
  } finally {
    analyzeModule.default = defaultAnalyze
    for (const worker of workers) {
      worker.removeAllListeners("exit")
      // The trace is over, but an error without a listener would still end
      // the process
      worker.removeAllListeners("error")
      worker.on("error", () => {})
    }
    await Promise.all(workers.map((worker) => worker.terminate()))
  }
}
