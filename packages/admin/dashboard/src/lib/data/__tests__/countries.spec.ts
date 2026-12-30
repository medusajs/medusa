import { afterEach, describe, expect, it, vi } from "vitest"

const i18nMock = vi.hoisted(() => ({
  language: undefined as string | undefined,
}))

vi.mock("i18next", () => ({ default: i18nMock }))

import { getCountryDisplayName } from "../countries"

describe("getCountryDisplayName", () => {
  afterEach(() => {
    i18nMock.language = undefined
  })

  it("returns the country name in the current admin language", () => {
    i18nMock.language = "ru"

    expect(getCountryDisplayName("de")).toBe("Германия")
  })

  it("supports admin language codes with a region", () => {
    i18nMock.language = "ptBR"

    expect(getCountryDisplayName("DE")).toBe("Alemanha")
  })

  it("falls back to the static English name without a language", () => {
    expect(getCountryDisplayName("ru")).toBe("Russian Federation")
  })

  it("falls back to the static English name for an invalid language", () => {
    i18nMock.language = "not a locale"

    expect(getCountryDisplayName("ru")).toBe("Russian Federation")
  })

  it("prefers the localized name over the given display name", () => {
    i18nMock.language = "ru"

    expect(
      getCountryDisplayName({ iso_2: "de", display_name: "Germany" })
    ).toBe("Германия")
  })

  it("falls back to the given display name, then the upper-cased code", () => {
    expect(
      getCountryDisplayName({ iso_2: "xx1", display_name: "Custom" })
    ).toBe("Custom")
    expect(getCountryDisplayName("xx1")).toBe("XX1")
  })

  it("returns an empty string without a code or display name", () => {
    expect(getCountryDisplayName(null)).toBe("")
    expect(getCountryDisplayName({})).toBe("")
  })
})
