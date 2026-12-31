import remarkMdx from "remark-mdx"
import remarkParse from "remark-parse"
import type { Estree } from "types"
import { unified } from "unified"
import { describe, expect, it, vi } from "vitest"
import { estreeToJs } from "../estree-to-js.js"
import {
  collectDeclarations,
  evaluateEstreeExpression,
  EvaluationScope,
  stringifyValue,
  UNRESOLVED,
} from "../utils/evaluate-expression.js"

const getEstree = (content: string): Estree => {
  const tree = unified().use(remarkParse).use(remarkMdx).parse(content)
  return (tree.children[0] as unknown as { data: { estree: Estree } }).data
    .estree
}

const evaluate = (expression: string, scope: EvaluationScope = {}) =>
  evaluateEstreeExpression(getEstree(`{${expression}}`), scope)

describe("estreeToJs", () => {
  const literal = (data: unknown) => expect.objectContaining({ data })

  it("converts arrays and objects, and flattens nested arrays", () => {
    expect(
      estreeToJs(getEstree(`{[{ title: "Cart", "data-id": 1 }, ["a", "b"]]}`))
    ).toEqual([
      { title: literal("Cart"), "data-id": literal(1) },
      literal("a"),
      literal("b"),
    ])
  })

  it("keeps a reference to the original node", () => {
    const estree = getEstree(`{["a"]}`)
    const [item] = estreeToJs(estree) as { original: { value: string } }[]
    item.original.value = "b"
    expect(estreeToJs(estree)).toEqual([literal("b")])
  })

  it("converts the text of JSX and template literals", () => {
    expect(
      estreeToJs(getEstree("{[<>Some <b>bold</b> text</>, `a ${b} c`]}"))
    ).toEqual([literal("Some  text"), literal("a  c")])
  })

  it("converts exported variables", () => {
    expect(estreeToJs(getEstree(`export const items = ["a"]`))).toEqual({
      name: "items",
      value: [literal("a")],
    })
  })

  it("returns undefined for unsupported code", () => {
    expect(estreeToJs(getEstree(`import a from "a"`))).toBeUndefined()
    expect(estreeToJs(getEstree("{fn()}"))).toBeUndefined()
    expect(estreeToJs(getEstree("{/* comment */}"))).toBeUndefined()
  })
})

describe("evaluateEstreeExpression", () => {
  const scope = {
    config: { version: { number: "2.0.0" } },
    key: "version",
    empty: null,
    fn: (a: string, b: string) => `${a}-${b}`,
  }

  it.each([
    ["1", 1],
    ["config.version.number", "2.0.0"],
    ["config[key].number", "2.0.0"],
    ["`v${config.version.number}!`", "v2.0.0!"],
    ["'v' + 2", "v2"],
    ["empty || 'a'", "a"],
    ["empty ?? 'a'", "a"],
    ["'' ?? 'a'", ""],
    ["empty && 'a'", null],
    ["key && 'a'", "a"],
    ["empty ? 'a' : 'b'", "b"],
    ["['a', key]", ["a", "version"]],
    ["{ a: 1, 'b-c': key }", { a: 1, "b-c": "version" }],
    ["fn('a', key)", "a-version"],
  ])("resolves %s", (expression, expected) => {
    expect(
      evaluate(
        expression.startsWith("{") ? `(${expression})` : expression,
        scope
      )
    ).toEqual(expected)
  })

  it.each([
    "missing",
    "config.missing",
    "empty.value",
    "`${missing}`",
    "`${config}`",
    "2 - 1",
    "missing || 'a'",
    "missing ? 'a' : 'b'",
    "['a', missing]",
    "({ a: missing })",
    "({ [key]: 1 })",
    "({ ...config })",
    "fn(missing)",
    "missing()",
    "key.toUpperCase()",
    "(() => 1)()",
    "/* comment */",
  ])("doesn't resolve %s", (expression) => {
    expect(evaluate(expression, scope)).toBe(UNRESOLVED)
  })

  it("only calls the scope's own functions", () => {
    const inherited = vi.fn()
    expect(evaluate("inherited()", Object.create({ inherited }))).toBe(
      UNRESOLVED
    )
    expect(evaluate("hasOwnProperty('a')")).toBe(UNRESOLVED)
    expect(inherited).not.toHaveBeenCalled()
  })
})

describe("collectDeclarations", () => {
  it("adds resolved variables to the scope in order", () => {
    const scope: EvaluationScope = { version: "2.0.0" }
    collectDeclarations(
      getEstree(
        "export const a = `v${version}`, b = missing\nexport const c = a + '!'\nexport function d() {}"
      ),
      scope
    )
    expect(scope).toEqual({ version: "2.0.0", a: "v2.0.0", c: "v2.0.0!" })
  })
})

describe("stringifyValue", () => {
  it.each([
    ["a", "a"],
    ["", ""],
    [0, "0"],
    [false, "false"],
    [null, undefined],
    [undefined, undefined],
    [{}, undefined],
    [() => {}, undefined],
  ])("converts %s to %s", (value, expected) => {
    expect(stringifyValue(value)).toBe(expected)
  })
})
