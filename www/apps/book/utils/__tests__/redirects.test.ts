import { describe, expect, test } from "vitest"
import redirects from "../redirects.mjs"

const items = await redirects!()

describe("redirects", () => {
  test("has a unique source for each redirect", () => {
    const sources = items.map(({ source }) => source)
    const duplicates = sources.filter(
      (source, index) => sources.indexOf(source) !== index
    )
    expect(duplicates).toEqual([])
  })

  test("uses valid sources and destinations", () => {
    const invalid = items.filter(
      ({ source, destination }) =>
        !source.startsWith("/") || !/^(\/|https:\/\/)/.test(destination)
    )
    expect(invalid).toEqual([])
  })

  test("doesn't redirect a path back to itself", () => {
    const destinations = new Map(
      items.map(({ source, destination }) => [source, destination])
    )
    const loops = items.filter(({ source }) => {
      const visited = new Set<string>()
      let current: string | undefined = source
      while (current && !visited.has(current)) {
        visited.add(current)
        current = destinations.get(current)
      }
      return current !== undefined
    })
    expect(loops).toEqual([])
  })
})
