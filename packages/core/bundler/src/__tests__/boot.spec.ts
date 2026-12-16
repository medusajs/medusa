import type { BundleAnalysis } from "../analysis"
import { formatBoot, summarizeBoot, type CpuProfile } from "../boot"

const MAIN = "/proj/.medusa/server/medusa-bundle.main.js"
const MAIN_URL = `file://${MAIN}`

const analysis: BundleAnalysis = {
  version: 1,
  bytes: 0,
  modules: [
    { key: "app:routes/a.js", bytes: 1 },
    { key: "nm:@medusajs/utils/dist/x.js", bytes: 1 },
    { key: "nm:@medusajs/utils/dist/y.js", bytes: 1 },
    { key: "nm:zod/index.js", bytes: 1 },
  ],
  externals: [],
  copied: [],
  leftOut: [],
  embedded: { files: 0, bytes: 0 },
  // Helpers, then a, x, y and zod, one line each
  positions: [
    [0, 0, -1],
    [1, 0, 0],
    [2, 0, 1],
    [3, 0, 2],
    [4, 0, 3],
  ],
}

type Frame = [functionName: string, url: string, line?: number, column?: number]

/** A profile with one node per frame and the self time of each, in microseconds */
function profile(frames: [Frame, number][]): CpuProfile {
  const nodes = frames.map(
    ([[functionName, url, line = 0, column = 0]], i) => ({
      id: i + 1,
      callFrame: { functionName, url, lineNumber: line, columnNumber: column },
    })
  )
  const samples: number[] = []
  const timeDeltas: number[] = []
  frames.forEach(([, microseconds], i) => {
    // Two samples, to see that they add up
    samples.push(i + 1, i + 1)
    timeDeltas.push(microseconds - 100, 100)
  })
  return { nodes, samples, timeDeltas }
}

const summarize = (frames: [Frame, number][], limit = 20) =>
  summarizeBoot(analysis, profile(frames), { mainFile: MAIN, limit })

describe("summarizeBoot", () => {
  const frames: [Frame, number][] = [
    [["(root)", ""], 0],
    [["(idle)", ""], 90_000],
    [["fn", MAIN_URL, 1, 4], 10_000],
    [["fn", MAIN_URL, 2, 0], 6_000],
    [["fn", MAIN_URL, 3, 2], 4_000],
    [["fn", MAIN_URL, 4, 0], 2_000],
    [["fn", MAIN_URL, 1, 80], 1_500],
    [["__commonJS", MAIN_URL, 0, 40], 30_000],
    [["readFileSync", "node:fs"], 5_000],
    [["(garbage collector)", ""], 3_000],
    [["(program)", ""], 1_000],
    [
      ["load", "file:///proj/.medusa/server/node_modules/pg/lib/index.js"],
      7_000,
    ],
    [["load", "file:///proj/.medusa/server/node_modules/@scope/p/i.js"], 500],
    [["boot", "file:///proj/.medusa/server/src/loader.js"], 250],
  ]

  it("adds up the self time by module and package", () => {
    const summary = summarize(frames)

    expect(summary.modules).toEqual([
      {
        key: "app:routes/a.js",
        package: "(app)",
        ms: 11.5,
        runMs: 11.5,
        loadMs: 0,
      },
      {
        key: "nm:@medusajs/utils/dist/x.js",
        package: "@medusajs/utils",
        ms: 6,
        runMs: 6,
        loadMs: 0,
      },
      {
        key: "nm:@medusajs/utils/dist/y.js",
        package: "@medusajs/utils",
        ms: 4,
        runMs: 4,
        loadMs: 0,
      },
      { key: "nm:zod/index.js", package: "zod", ms: 2, runMs: 2, loadMs: 0 },
    ])
    expect(summary.packages).toEqual([
      { name: "(app)", ms: 11.5, runMs: 11.5, loadMs: 0 },
      { name: "@medusajs/utils", ms: 10, runMs: 10, loadMs: 0 },
      { name: "pg", ms: 7, runMs: 7, loadMs: 0, onDisk: true },
      { name: "zod", ms: 2, runMs: 2, loadMs: 0 },
      { name: "@scope/p", ms: 0.5, runMs: 0.5, loadMs: 0, onDisk: true },
      { name: "(app)", ms: 0.25, runMs: 0.25, loadMs: 0, onDisk: true },
    ])
  })

  it("counts all CPU time but idle time", () => {
    expect(summarize(frames).cpuMs).toBeCloseTo(
      11.5 + 10 + 2 + 30 + 5 + 3 + 1 + 7 + 0.5 + 0.25
    )
  })

  it("keeps what is not in a module apart", () => {
    expect(summarize(frames).other).toEqual([
      { name: "loading modules", ms: 30 },
      { name: "node", ms: 5 },
      { name: "garbage collector", ms: 3 },
      { name: "program", ms: 1 },
    ])
  })

  it("puts the entry and gaps in loading modules", () => {
    const summary = summarizeBoot(
      {
        ...analysis,
        positions: [
          [0, 0, -1],
          [0, 600, 3],
          [5, 0, -1],
        ],
      },
      profile([
        [["fn", MAIN_URL, 0, 598], 2_000],
        [["fn", MAIN_URL, 0, 300], 1_000],
        [["fn", MAIN_URL, 7, 0], 4_000],
      ]),
      { mainFile: MAIN, limit: 0 }
    )

    expect(summary.modules).toEqual([
      { key: "nm:zod/index.js", package: "zod", ms: 2, runMs: 2, loadMs: 0 },
    ])
    expect(summary.other).toEqual([{ name: "loading modules", ms: 5 }])
  })

  it("lists as many packages and modules as the limit says", () => {
    const summary = summarize(frames, 2)

    expect(summary.packages.map((item) => item.name)).toEqual([
      "(app)",
      "@medusajs/utils",
    ])
    expect(summary.more.count).toBe(4)
    expect(summary.more.ms).toBeCloseTo(9.75)
    expect(summary.modules).toHaveLength(2)
    // 0 lists everything
    const all = summarize(frames, 0)
    expect(all.packages).toHaveLength(6)
    expect(all.more).toEqual({ count: 0, ms: 0 })
    expect(all.modules).toHaveLength(4)
  })

  it("throws when the analysis has no positions", () => {
    const { positions, ...without } = analysis

    expect(() =>
      summarizeBoot(without, profile([]), { mainFile: MAIN, limit: 0 })
    ).toThrow("medusa build --bundle --analyze")
  })
})

describe("summarizeBoot, loading time", () => {
  // root -> a's function -> the loader -> x's function, and the loader again
  // from a for a module that was never sampled
  const nodes: CpuProfile["nodes"] = [
    ["(root)", "", 0, 0, [2]],
    ["fn", MAIN_URL, 1, 0, [3, 5]],
    ["", MAIN_URL, 0, 40, [4]],
    ["fn", MAIN_URL, 2, 0, []],
    ["", MAIN_URL, 0, 90, []],
    ["RegExp: a+", "", 0, 0, []],
    ["readFileUtf8", "", 0, 0, []],
  ].map(([functionName, url, lineNumber, columnNumber, children], i) => ({
    id: i + 1,
    callFrame: { functionName, url, lineNumber, columnNumber },
    children,
  })) as CpuProfile["nodes"]

  it("gives loader time to the module that runs next below it", () => {
    const summary = summarizeBoot(
      analysis,
      {
        nodes,
        samples: [2, 3, 3, 4, 3, 2],
        timeDeltas: [1_000, 2_000, 3_000, 500, 4_000, 250],
      },
      { mainFile: MAIN, limit: 0 }
    )

    expect(summary.modules).toEqual(
      [
        // Nothing ran below the loader after its last sample: a required it
        {
          key: "app:routes/a.js",
          package: "(app)",
          ms: 5.25,
          runMs: 1.25,
          loadMs: 4,
        },
        {
          key: "nm:@medusajs/utils/dist/x.js",
          package: "@medusajs/utils",
          ms: 5.5,
          runMs: 0.5,
          loadMs: 5,
        },
      ].sort((a, b) => b.ms - a.ms)
    )
    expect(summary.other).toEqual([])
    expect(summary.cpuMs).toBeCloseTo(10.75)
  })

  it("gives it to the requiring module when nothing below was sampled", () => {
    const summary = summarizeBoot(
      analysis,
      { nodes, samples: [5, 2], timeDeltas: [3_000, 1_000] },
      { mainFile: MAIN, limit: 0 }
    )

    expect(summary.modules).toEqual([
      { key: "app:routes/a.js", package: "(app)", ms: 4, runMs: 1, loadMs: 3 },
    ])
  })

  it("counts native functions as node and regular expressions together", () => {
    const summary = summarizeBoot(
      analysis,
      { nodes, samples: [6, 7], timeDeltas: [2_000, 1_000] },
      { mainFile: MAIN, limit: 0 }
    )

    expect(summary.other).toEqual([
      { name: "regular expressions", ms: 2 },
      { name: "node", ms: 1 },
    ])
  })
})

describe("formatBoot", () => {
  it("prints the time to ready, the tables and what each category is", () => {
    const summary = summarizeBoot(
      analysis,
      profile([
        [["fn", MAIN_URL, 1, 0], 10_000],
        [["fn", MAIN_URL, 0, 40], 30_000],
        [["(garbage collector)", ""], 3_000],
      ]),
      { mainFile: MAIN, limit: 20 }
    )
    const text = formatBoot(summary, { readyMs: 962.4 })

    expect(text.split("\n")[0]).toBe("Boot: ready after 962 ms, 43 ms of CPU")
    expect(text).toContain("  10.0 ms  10.0 ms  0.0 ms  (app)")
    expect(text).toContain("  10.0 ms  10.0 ms  0.0 ms  app:routes/a.js")
    expect(text).toContain("  30.0 ms  loading modules")
    expect(text).toContain("load: getting its modules ready")
    expect(text).toContain("garbage collector: V8 freeing memory.")
    expect(text).not.toMatch(/[^\x00-\x7f]/)
  })

  it("leaves out the time to ready when it was not measured", () => {
    const text = formatBoot(
      summarizeBoot(analysis, profile([]), { mainFile: MAIN, limit: 5 })
    )

    expect(text.split("\n")[0]).toBe("Boot: 0 ms of CPU")
    expect(text).toContain("nothing")
  })
})
