/**
 * A run of generated code: from `line` (0-based) and `column` up to the next
 * run, the code belongs to `modules[module]` of the analysis, or to no module
 * when `module` is -1.
 */
export type PositionRun = [line: number, column: number, module: number]

/** The module of code that belongs to none: esbuild's helpers, the entry */
export const NO_MODULE = -1

/**
 * How far before the start of a run (columns, on the same line) a position
 * still counts as the run's. V8 reports a function where it starts, and a
 * module's first mapping is usually at that position or 1 to 4 columns after.
 */
export const SNAP_COLUMNS = 8

const BASE64 =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
const DIGITS = new Int8Array(128).fill(-1)
for (let i = 0; i < BASE64.length; i++) {
  DIGITS[BASE64.charCodeAt(i)] = i
}

/**
 * Decodes a source map's `mappings` and calls `onSegment` for each segment
 * that has a source, in file order, with the generated position (0-based) and
 * the index into `sources`. Segments without a source are skipped.
 */
export function decodeMappings(
  mappings: string,
  onSegment: (line: number, column: number, source: number) => void
) {
  // Generated column (restarts each line), source, original line, original
  // column and name: each is relative to the previous segment's
  const fields = [0, 0, 0, 0, 0]
  let line = 0
  let count = 0
  let value = 0
  let shift = 0

  // A segment with 4 or 5 fields has a source; the others are unmapped. The
  // running totals in `fields` are updated as each field is read.
  const endSegment = () => {
    if (count >= 4) {
      onSegment(line, fields[0], fields[1])
    }
    count = 0
  }

  for (let i = 0; i < mappings.length; i++) {
    const code = mappings.charCodeAt(i)
    if (code === 44) {
      // ,
      endSegment()
    } else if (code === 59) {
      // ;
      endSegment()
      line++
      fields[0] = 0
    } else {
      const digit = code < 128 ? DIGITS[code] : -1
      if (digit === -1) {
        throw new Error(
          `Invalid character "${mappings[i]}" in the source map's mappings`
        )
      }
      value |= (digit & 31) << shift
      if (digit & 32) {
        shift += 5
      } else {
        // The lowest bit is the sign
        fields[count < 5 ? count : 4] +=
          value & 1 ? -(value >>> 1) : value >>> 1
        count++
        value = 0
        shift = 0
      }
    }
  }
  endSegment()
}

/**
 * Reduces a source map to runs, in file order. Everything before the first
 * mapping is a run of its own with no module (esbuild's helpers, such as the
 * thunk that evaluates each module, are there and are not mapped), and so is
 * the code of a source `moduleOf` doesn't know (the entry). Consecutive
 * mappings of the same module are one run.
 */
export function createPositions(
  map: { sources: string[]; mappings: string },
  moduleOf: (source: string) => number
): PositionRun[] {
  const modules = map.sources.map((source) => moduleOf(source))
  const runs: PositionRun[] = [[0, 0, NO_MODULE]]
  decodeMappings(map.mappings, (line, column, source) => {
    const module = modules[source] ?? NO_MODULE
    const last = runs[runs.length - 1]
    if (last[2] === module) {
      return
    }
    if (last[0] === line && last[1] === column) {
      // The first mapping is at the very start: it replaces the gap
      last[2] = module
      if (runs.length > 1 && runs[runs.length - 2][2] === module) {
        runs.pop()
      }
      return
    }
    runs.push([line, column, module])
  })
  return runs
}

/**
 * The module the code at a generated position (0-based line and column, as V8
 * reports a function's start) belongs to, or -1 for none.
 *
 * The run that contains the position, except that a position up to
 * SNAP_COLUMNS before the next run's start, on the same line, is that run's:
 * a function starts a few columns before its first mapping, while esbuild's
 * helpers, hundreds of columns before the first mapping of the file, are
 * left to the run before it.
 */
export function findModule(
  runs: PositionRun[],
  line: number,
  column: number
): number {
  let low = 0
  let high = runs.length
  // The last run that starts at or before the position
  while (low < high) {
    const middle = (low + high) >> 1
    const [runLine, runColumn] = runs[middle]
    if (runLine < line || (runLine === line && runColumn <= column)) {
      low = middle + 1
    } else {
      high = middle
    }
  }
  const next = runs[low]
  if (next && next[0] === line && next[1] - column <= SNAP_COLUMNS) {
    return next[2]
  }
  return low === 0 ? NO_MODULE : runs[low - 1][2]
}
