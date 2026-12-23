// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { ReactNode } from "react"
import { Control, useForm } from "react-hook-form"
import { afterEach, describe, expect, it, vi } from "vitest"
import { castNumber } from "../../../lib/cast-number"

const mocks = vi.hoisted(() => ({
  language: "en",
  control: null as Control<any> | null,
  onChange: vi.fn(),
}))

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: mocks.language },
  }),
}))

vi.mock("../hooks", () => ({
  useDataGridCell: () => ({
    field: "amount",
    control: mocks.control,
    renderProps: {
      container: {},
      input: {
        ref: () => {},
        onBlur: () => {},
        onFocus: () => {},
        onChange: mocks.onChange,
      },
    },
  }),
  useDataGridCellError: () => ({}),
}))

vi.mock("./data-grid-cell-container", () => ({
  DataGridCellContainer: ({ children }: { children: ReactNode }) => (
    <div>{children}</div>
  ),
}))

import { DataGridCurrencyCell } from "./data-grid-currency-cell"

const Grid = () => {
  const form = useForm<any>({ defaultValues: { amount: "" } })
  mocks.control = form.control

  return <DataGridCurrencyCell context={{} as any} code="eur" />
}

const typeAmount = (value: string) => {
  render(<Grid />)

  const input = screen.getByRole("textbox")
  fireEvent.change(input, { target: { value } })
  fireEvent.blur(input)

  const [next] = mocks.onChange.mock.calls.at(-1)!
  return castNumber(next)
}

afterEach(() => {
  cleanup()
  mocks.onChange.mockReset()
  mocks.language = "en"
  vi.restoreAllMocks()
})

describe("DataGridCurrencyCell", () => {
  it("should read a comma as the decimal separator when the admin language uses one", () => {
    mocks.language = "tr"

    expect(typeAmount("99,90")).toBe(99.9)
  })

  it("should read a dot as the decimal separator when the admin language uses one", () => {
    mocks.language = "en"

    expect(typeAmount("99.90")).toBe(99.9)
  })

  it("should read a dot as the decimal separator when the admin language uses one and the browser uses a comma", () => {
    const NumberFormat = Intl.NumberFormat
    vi.spyOn(Intl, "NumberFormat").mockImplementation(function (
      locale?: Intl.LocalesArgument,
      options?: Intl.NumberFormatOptions
    ) {
      return new NumberFormat(locale ?? "tr", options)
    } as typeof Intl.NumberFormat)
    mocks.language = "en"

    expect(typeAmount("99.90")).toBe(99.9)
  })
})
