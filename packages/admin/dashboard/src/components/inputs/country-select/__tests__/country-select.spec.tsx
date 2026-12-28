// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const i18nMock = vi.hoisted(() => ({ language: "en" }))

vi.mock("i18next", () => ({ default: i18nMock }))

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: i18nMock,
  }),
}))

vi.mock("../../combobox", async () => {
  const { forwardRef } = await import("react")

  return {
    Combobox: forwardRef<
      HTMLUListElement,
      { options: { label: string; value: string }[] }
    >(({ options }, ref) => (
      <ul ref={ref}>
        {options.map((option) => (
          <li key={option.value}>{option.label}</li>
        ))}
      </ul>
    )),
  }
})

import { formatLocaleCode } from "../../../../i18n/config"
import { CountrySelect } from "../country-select"

describe("CountrySelect", () => {
  afterEach(() => {
    cleanup()
    i18nMock.language = "en"
  })

  it.each(["ptBR", "ptPT", "enGB", "zhCN", "zhTW"])(
    "renders localized, sorted options for the %s admin language",
    (language) => {
      i18nMock.language = language

      render(<CountrySelect />)

      const labels = screen
        .getAllByRole("listitem")
        .map((item) => item.textContent!)

      expect(labels).toEqual(
        [...labels].sort((a, b) =>
          a.localeCompare(b, formatLocaleCode(language))
        )
      )
    }
  )

  it("renders country names in the admin language", () => {
    i18nMock.language = "ptBR"

    render(<CountrySelect />)

    expect(screen.getByText("Alemanha")).toBeTruthy()
  })
})
