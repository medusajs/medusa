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

export type Analysis = {
  deps: Set<string>
  imports: Set<string>
  assets: Set<string>
  isESM: boolean
}

export type Job = AnalysisSettings & { warnings: Set<Error> }

export type AnalyzeFunction = (
  file: string,
  source: string,
  job: Job
) => Promise<Analysis>

export const WORKER_FILE = path.join(__dirname, "trace-analysis-worker.js")

type PendingRequest = {
  resolve: (analysis: Analysis) => void
  reject: (error: Error) => void
  job: Job
}

/**
 * The worker threads of one trace and the files they were sent. Started on
 * the first file: the settings come from nft's job, which only exists then.
 */
export class AnalysisPool {
  private workers: Worker[] = []
  private pending = new Map<number, PendingRequest>()
  private failure: Error | undefined
  private nextId = 0

  constructor(
    private input: TraceInput,
    private threadCount: number
  ) {}

  // nft calls it without its object (`analyze_1.default(...)`), so it's an
  // arrow function property: a method would lose `this`
  analyze: AnalyzeFunction = (file, source, job) => {
    if (this.failure) {
      return Promise.reject(this.failure)
    }
    if (!this.started) {
      this.start({
        analysis: job.analysis,
        base: job.base,
        cwd: job.cwd,
        ts: job.ts,
        mixedModules: job.mixedModules,
      })
    }
    const id = this.nextId++
    return new Promise<Analysis>((resolve, reject) => {
      this.pending.set(id, { resolve, reject, job })
      this.workers[id % this.threadCount].postMessage({
        id,
        file,
        source,
      } satisfies AnalysisRequest)
    })
  }

  get started(): boolean {
    return this.workers.length > 0
  }

  async stop(): Promise<void> {
    for (const worker of this.workers) {
      worker.removeAllListeners("exit")
      // The trace is over, but an error without a listener would still end
      // the process
      worker.removeAllListeners("error")
      worker.on("error", () => {})
    }
    await Promise.all(this.workers.map((worker) => worker.terminate()))
  }

  private start(settings: AnalysisSettings) {
    this.workers = Array.from({ length: this.threadCount }, () => {
      const worker = new Worker(WORKER_FILE, {
        workerData: { input: this.input, settings },
      })
      worker.on("message", (response: AnalysisResponse) =>
        this.answer(response)
      )
      worker.on("error", (error) =>
        this.fail(
          new Error(
            `A trace analysis thread failed: ${error?.message ?? error}`
          )
        )
      )
      worker.on("exit", (code) =>
        this.fail(
          new Error(`A trace analysis thread stopped (exit code ${code})`)
        )
      )
      return worker
    })
  }

  private answer({ id, result, error, warnings }: AnalysisResponse) {
    const request = this.pending.get(id)
    if (!request) {
      return
    }
    this.pending.delete(id)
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

  // The files a failed thread was given would never be answered: the trace
  // fails instead of waiting for them
  private fail(error: Error) {
    this.failure ??= error
    for (const { reject } of this.pending.values()) {
      reject(this.failure)
    }
    this.pending.clear()
  }
}
