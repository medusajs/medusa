import { describe, expect, it } from "vitest"
import Formatter from "../formatter.js"

describe("normalizeCommentNewLine", () => {
  it("adds an empty line before comments and removes those after them", () => {
    expect(
      new Formatter().normalizeCommentNewLine(
        "a: string\n  /** B */\n\n\nb: string"
      )
    ).toBe("a: string\n\n  /** B */\nb: string")
  })
})

describe("addCommentsToSourceFile", () => {
  it("adds the comment before the content", () => {
    expect(
      new Formatter().addCommentsToSourceFile("* Test\n ", "const a = 1")
    ).toBe("/**\n * Test\n */\n\nconst a = 1")
  })

  it("returns the content as-is without a comment", () => {
    expect(new Formatter().addCommentsToSourceFile("", "const a = 1")).toBe(
      "const a = 1"
    )
  })
})
