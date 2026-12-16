import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import path from "path"
import {
  createPositions,
  decodeMappings,
  findModule,
  SNAP_COLUMNS,
  type PositionRun,
} from "../positions"

const BASE64 =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"

function vlq(value: number): string {
  let rest = value < 0 ? (-value << 1) | 1 : value << 1
  let out = ""
  do {
    let digit = rest & 31
    rest >>>= 5
    if (rest > 0) {
      digit |= 32
    }
    out += BASE64[digit]
  } while (rest > 0)
  return out
}

/**
 * Encodes lines of segments, each `[column, source, line, column]` (absolute,
 * or just `[column]` for an unmapped one), as a source map's `mappings`.
 */
function encode(lines: number[][][]): string {
  let source = 0
  let originalLine = 0
  let originalColumn = 0
  return lines
    .map((segments) => {
      let column = 0
      return segments
        .map((segment) => {
          let out = vlq(segment[0] - column)
          column = segment[0]
          if (segment.length > 1) {
            out +=
              vlq(segment[1] - source) +
              vlq(segment[2] - originalLine) +
              vlq(segment[3] - originalColumn)
            source = segment[1]
            originalLine = segment[2]
            originalColumn = segment[3]
          }
          return out
        })
        .join(",")
    })
    .join(";")
}

const collect = (mappings: string) => {
  const found: number[][] = []
  decodeMappings(mappings, (line, column, source) =>
    found.push([line, column, source])
  )
  return found
}

describe("decodeMappings", () => {
  it("decodes positions and sources, relative to the previous segment", () => {
    const mappings = encode([
      [
        [2, 0, 0, 0],
        [40, 1, 3, 7],
      ],
      [],
      [[0, 1, 4, 0]],
      [[300, 0, 9, 9]],
    ])

    expect(collect(mappings)).toEqual([
      [0, 2, 0],
      [0, 40, 1],
      [2, 0, 1],
      [3, 300, 0],
    ])
  })

  it("skips segments without a source", () => {
    const mappings = encode([
      [[0], [5, 2, 0, 0], [9]],
      [[1], [3, 1, 0, 0]],
    ])

    expect(collect(mappings)).toEqual([
      [0, 5, 2],
      [1, 3, 1],
    ])
  })

  it("reads large values", () => {
    // A column 5000 away
    expect(collect(`CAAAA;AAAAA,${vlq(5000)}AAA`)).toEqual([
      [0, 1, 0],
      [1, 0, 0],
      [1, 5000, 0],
    ])
  })

  it("rejects characters that are not base64", () => {
    expect(() => decodeMappings("AA$A", () => {})).toThrow("Invalid character")
  })
})

describe("createPositions", () => {
  const moduleOf = (source: string) =>
    ({ "a.js": 0, "b.js": 1, "c.js": 0 })[source] ?? -1
  const make = (lines: number[][][], sources = ["a.js", "b.js", "c.js"]) =>
    createPositions({ sources, mappings: encode(lines) }, moduleOf)

  it("starts with a run of no module, up to the first mapping", () => {
    expect(make([[[600, 0, 0, 0]]])).toEqual([
      [0, 0, -1],
      [0, 600, 0],
    ])
  })

  it("lets a mapping at the very start replace that run", () => {
    expect(make([[[0, 0, 0, 0]]])).toEqual([[0, 0, 0]])
    expect(make([[[0, 2, 0, 0]], [[0, 0, 0, 0]]])).toEqual([[0, 0, 0]])
  })

  it("makes one run of consecutive mappings of the same module", () => {
    const runs = make([
      [
        [10, 0, 0, 0],
        [20, 0, 0, 5],
        [30, 2, 0, 0],
      ],
      [[0, 0, 1, 0]],
      [[0, 1, 0, 0]],
      [[4, 0, 0, 0]],
    ])

    // a.js and c.js are the same module
    expect(runs).toEqual([
      [0, 0, -1],
      [0, 10, 0],
      [2, 0, 1],
      [3, 4, 0],
    ])
  })

  it("gives sources it has no module for no module", () => {
    const runs = make(
      [[[10, 0, 0, 0]], [[0, 1, 0, 0]], [[0, 2, 0, 0]]],
      ["a.js", "__medusa-entry.js", "b.js"]
    )

    expect(runs).toEqual([
      [0, 0, -1],
      [0, 10, 0],
      [1, 0, -1],
      [2, 0, 1],
    ])
  })

  it("has only the gap for a map without mappings", () => {
    expect(make([[]])).toEqual([[0, 0, -1]])
  })
})

describe("findModule", () => {
  const runs: PositionRun[] = [
    [0, 0, -1],
    [0, 600, 4],
    [3, 0, 2],
    [3, 50, -1],
    [9, 20, 7],
  ]

  it("finds the run a position is in", () => {
    expect(findModule(runs, 0, 700)).toBe(4)
    expect(findModule(runs, 2, 10)).toBe(4)
    expect(findModule(runs, 3, 20)).toBe(2)
    expect(findModule(runs, 3, 50)).toBe(-1)
    expect(findModule(runs, 50, 0)).toBe(7)
  })

  it("leaves esbuild's helpers before the first mapping to no module", () => {
    expect(findModule(runs, 0, 0)).toBe(-1)
    expect(findModule(runs, 0, 120)).toBe(-1)
    expect(findModule(runs, 0, 600 - SNAP_COLUMNS - 1)).toBe(-1)
  })

  it("gives a function that starts just before its first mapping to its module", () => {
    expect(findModule(runs, 0, 598)).toBe(4)
    expect(findModule(runs, 0, 600 - SNAP_COLUMNS)).toBe(4)
    // Only on the same line
    expect(findModule(runs, 2, 599)).toBe(4)
    expect(findModule(runs, 8, 19)).toBe(-1)
    expect(findModule(runs, 9, 19)).toBe(7)
  })

  it("has no module without runs", () => {
    expect(findModule([], 0, 0)).toBe(-1)
  })
})

describe("with a source map made by esbuild", () => {
  it("maps each module's functions to its source", async () => {
    const root = realpathSync(mkdtempSync(path.join(tmpdir(), "medusa-pos-")))
    mkdirSync(path.join(root, "out"))
    writeFileSync(
      path.join(root, "one.js"),
      `const two = require("./two")\nmodule.exports = function one() { return two() }\n`
    )
    writeFileSync(
      path.join(root, "two.js"),
      `module.exports = function two() { return 2 }\n`
    )
    const result = await require("esbuild").build({
      entryPoints: [path.join(root, "one.js")],
      outfile: path.join(root, "out/main.js"),
      absWorkingDir: root,
      bundle: true,
      write: false,
      platform: "node",
      format: "cjs",
      sourcemap: "external",
      sourcesContent: false,
      minifyWhitespace: true,
      logLevel: "silent",
    })
    const code = result.outputFiles.find((file: any) =>
      file.path.endsWith("main.js")
    ).text
    const map = JSON.parse(
      result.outputFiles.find((file: any) => file.path.endsWith(".map")).text
    )
    const modules = ["one.js", "two.js"]
    const runs = createPositions(map, (source) =>
      modules.indexOf(path.basename(source))
    )
    const lines = code.split("\n")
    const at = (text: string) => {
      const line = lines.findIndex((l: string) => l.includes(text))
      return findModule(runs, line, lines[line].indexOf(text))
    }

    expect(at("function one")).toBe(0)
    expect(at("function two")).toBe(1)
    // esbuild's helper is before everything the map names
    expect(at("function __require")).toBe(-1)
    expect(runs[0]).toEqual([0, 0, -1])
  })
})
