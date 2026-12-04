// @vitest-environment jsdom
import React from "react"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { useForm, UseFormReturn } from "react-hook-form"
import { afterEach, describe, expect, it, vi } from "vitest"

import { ProductCreateSchemaType } from "../../../../types"
import { ProductCreateVariantsSection } from "./product-create-details-variant-section"

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}))

vi.mock("@medusajs/ui", () => {
  const Passthrough = ({ children }: { children?: React.ReactNode }) => (
    <>{children}</>
  )

  return {
    Alert: Passthrough,
    Checkbox: () => null,
    clx: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
    Heading: Passthrough,
    Hint: Passthrough,
    InlineTip: Passthrough,
    Label: Passthrough,
    Text: Passthrough,
    Tooltip: ({
      children,
      content,
    }: {
      children: React.ReactNode
      content: string
    }) => (
      <span data-testid="tooltip" title={content}>
        {children}
      </span>
    ),
  }
})

vi.mock("@medusajs/icons", () => ({
  InformationCircle: () => null,
}))

vi.mock("../../../../../../../components/common/form", () => ({
  Form: {
    Field: ({
      render,
    }: {
      render: (props: { field: object }) => React.ReactNode
    }) => <>{render({ field: {} })}</>,
    Item: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    Control: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  },
}))

/**
 * Stands in for drag and drop: each list renders a button that reverses its items.
 */
vi.mock("../../../../../../../components/common/sortable-list", () => {
  type Item = { id: string }

  const List = ({
    items,
    onChange,
    renderItem,
  }: {
    items: Item[]
    onChange: (items: Item[]) => void
    renderItem: (item: Item, index: number) => React.ReactNode
  }) => (
    <div>
      <button
        type="button"
        data-testid={`reverse:${items.map((item) => item.id).join(",")}`}
        onClick={() => onChange([...items].reverse())}
      />
      {items.map((item, index) => (
        <div key={item.id}>{renderItem(item, index)}</div>
      ))}
    </div>
  )

  return {
    SortableList: Object.assign(List, {
      Item: ({ children }: { children: React.ReactNode }) => <>{children}</>,
      DragHandle: () => null,
    }),
  }
})

vi.mock("../../../../../../../components/common/switch-box", () => ({
  SwitchBox: () => null,
}))

vi.mock("../../../../../../../components/inputs/chip-input", () => ({
  ChipInput: () => null,
}))

vi.mock("../../../../../../../components/inputs/combobox", () => ({
  Combobox: ({ value }: { value?: string[] }) => (
    <div data-testid="combobox">{(value ?? []).join(",")}</div>
  ),
}))

vi.mock("../../../../../../../hooks/api", () => ({
  productOptionsQueryKeys: { list: () => ["product_options"] },
}))

// The global Material option, with its values ranked Wool, Cotton, Linen
const material = {
  id: "opt_material",
  title: "Material",
  values: [
    { id: "optval_cotton", value: "Cotton", rank: 1 },
    { id: "optval_linen", value: "Linen", rank: 2 },
    { id: "optval_wool", value: "Wool", rank: 0 },
  ],
}

vi.mock("../../../../../../../hooks/use-combobox-data", () => ({
  useComboboxData: () => ({
    options: [{ label: "Material", value: "opt_material", option: material }],
    searchValue: "",
    onSearchValueChange: vi.fn(),
    fetchNextPage: vi.fn(),
    isFetchingNextPage: false,
    isLoading: false,
  }),
}))

vi.mock("../../../../../../../lib/client", () => ({
  sdk: {},
}))

const options = [
  { title: "Size", values: ["S", "M"] },
  {
    id: "opt_material",
    title: "Material",
    values: ["Cotton", "Wool"],
    value_ids: ["optval_cotton", "optval_wool"],
  },
]

let form: UseFormReturn<ProductCreateSchemaType>

const Harness = ({
  initialOptions = options,
}: {
  initialOptions?: typeof options | { title: string; values: string[] }[]
}) => {
  form = useForm<ProductCreateSchemaType>({
    defaultValues: {
      enable_variants: true,
      options: initialOptions,
      variants: [],
    } as unknown as ProductCreateSchemaType,
  })

  return <ProductCreateVariantsSection form={form} />
}

const variantTitles = () =>
  form.getValues("variants").map((variant) => variant.title)

describe("ProductCreateVariantsSection", () => {
  afterEach(() => {
    cleanup()
  })

  it("should reorder the options and generate the variants in their order", () => {
    render(<Harness />)

    fireEvent.click(screen.getByTestId("reverse:new:Size,opt_material"))

    expect(form.getValues("options").map((option) => option.title)).toEqual([
      "Material",
      "Size",
    ])
    expect(variantTitles()).toEqual([
      "Cotton / S",
      "Cotton / M",
      "Wool / S",
      "Wool / M",
    ])
  })

  it("should reorder the values of a new option and generate the variants in their order", () => {
    render(<Harness />)

    fireEvent.click(screen.getByTestId("reverse:S,M"))

    expect(form.getValues("options")[0].values).toEqual(["M", "S"])
    expect(variantTitles()).toEqual([
      "M / Cotton",
      "M / Wool",
      "S / Cotton",
      "S / Wool",
    ])
  })

  it("should not allow reordering the values of an existing option", () => {
    render(<Harness />)

    expect(screen.queryByTestId("reverse:Cotton,Wool")).toBeNull()
  })

  it("should show the selected values of an existing option in the option's order", () => {
    render(<Harness />)

    // The first combobox picks the options, the last one Material's values
    expect(screen.getAllByTestId("combobox").at(-1)?.textContent).toBe(
      "optval_wool,optval_cotton"
    )
  })

  it("should explain that the values of an existing option are managed from the option", () => {
    render(<Harness />)

    expect(screen.getAllByTestId("tooltip").map((t) => t.title)).toEqual([
      "productOptions.manage.globalOption",
    ])
  })

  it("should not list the untitled option added when variants are enabled", () => {
    render(<Harness initialOptions={[{ title: "", values: [] }]} />)

    expect(screen.queryByText("fields.values")).toBeNull()
  })
})
