import { existsSync } from "fs"
import { availableParallelism } from "os"
import type { TraceInput } from "./trace"
import {
  AnalysisPool,
  WORKER_FILE,
  type AnalyzeFunction,
} from "./trace-analysis-pool"

// More threads than this didn't make a dtc-starter trace faster: the walk of
// the graph on the main thread is then what it waits for
const MAX_THREADS = 2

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
  const pool = new AnalysisPool(input, availableThreads)
  // nft calls it through the module's exports object, so replacing the export
  // reaches its calls
  analyzeModule.default = pool.analyze

  try {
    const result = await trace()
    if (!pool.started && input.entries.length) {
      // The trace is right, but ran on one thread
      console.warn(
        "Tracing the bundle's files on one thread: @vercel/nft no longer calls its analyze export"
      )
    }
    return result
  } finally {
    analyzeModule.default = defaultAnalyze
    await pool.stop()
  }
}
