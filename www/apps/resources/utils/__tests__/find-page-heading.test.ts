import { describe, expect, test } from "vitest"
import findPageHeading from "../find-page-heading.mjs"

describe("findPageHeading", () => {
  test("returns the first heading", () => {
    expect(
      findPageHeading("import A from 'a'\n\n# Cart Module\n\n# Another")
    ).toBe("Cart Module")
  })

  test("returns undefined without a heading", () => {
    expect(findPageHeading("Content")).toBeUndefined()
  })
})
