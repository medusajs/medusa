// @vitest-environment jsdom
import React from "react"
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { useForm } from "react-hook-form"
import { afterEach, describe, expect, it, vi } from "vitest"
import { HttpTypes } from "@medusajs/types"

import { ProductOptionsManageForm } from "./product-options-manage-form"

const mutateAsync = vi.hoisted(() => vi.fn())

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
    Button: ({ children, type }: React.ComponentProps<"button">) => (
      <button type={type}>{children}</button>
    ),
    Hint: Passthrough,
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
    toast: {
      success: vi.fn(),
      error: vi.fn(),
    },
  }
})

vi.mock("@medusajs/icons", () => ({
  InformationCircle: () => null,
}))

vi.mock("../../../../../components/common/form", () => ({
  Form: {
    Label: ({ children }: { children: React.ReactNode }) => (
      <label>{children}</label>
    ),
    Hint: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    Field: ({
      render,
    }: {
      render: (props: { field: object }) => React.ReactNode
    }) => <>{render({ field: {} })}</>,
    Item: ({ children }: { children: React.ReactNode }) => (
      <div>{children}</div>
    ),
    Control: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    ErrorMessage: () => null,
  },
}))

/**
 * Stands in for drag and drop: each list renders a button that reverses its items.
 */
vi.mock("../../../../../components/common/sortable-list", () => {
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

vi.mock("../../../../../components/inputs/combobox", () => ({
  Combobox: ({ value }: { value?: string[] }) => (
    <div data-testid="combobox">{(value ?? []).join(",")}</div>
  ),
}))

vi.mock("../../../../../components/modals", () => ({
  RouteDrawer: {
    Form: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    Body: ({ children }: { children: React.ReactNode }) => (
      <div>{children}</div>
    ),
    Footer: ({ children }: { children: React.ReactNode }) => (
      <div>{children}</div>
    ),
    Close: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  },
  useRouteModal: () => ({ handleSuccess: vi.fn() }),
}))

vi.mock("../../../../../components/utilities/keybound-form", () => ({
  KeyboundForm: ({
    children,
    onSubmit,
  }: {
    children: React.ReactNode
    onSubmit: React.FormEventHandler<HTMLFormElement>
  }) => (
    <form data-testid="form" onSubmit={onSubmit}>
      {children}
    </form>
  ),
}))

vi.mock("../../../../../dashboard-app", () => ({
  useExtendableForm: ({ defaultValues }: { defaultValues: object }) =>
    useForm({ defaultValues }),
}))

vi.mock("../../../../../hooks/api", () => ({
  productOptionsQueryKeys: { list: () => ["product_options"] },
  useLinkProductOptions: () => ({ mutateAsync, isPending: false }),
}))

vi.mock("../../../../../providers/extension-provider", () => ({
  useExtension: () => ({ getFormConfigs: () => [] }),
}))

vi.mock("../../../../../hooks/use-combobox-data", () => ({
  useComboboxData: () => ({
    options: [],
    searchValue: "",
    onSearchValueChange: vi.fn(),
    fetchNextPage: vi.fn(),
    isFetchingNextPage: false,
    isLoading: false,
  }),
}))

vi.mock("../../../../../lib/client", () => ({
  sdk: {},
}))

const product = {
  id: "prod_1",
  options: [
    {
      id: "opt_size",
      title: "Size",
      is_exclusive: true,
      values: [
        { id: "optval_large", value: "large" },
        { id: "optval_small", value: "small" },
      ],
    },
    {
      id: "opt_color",
      title: "Color",
      is_exclusive: false,
      // Selected in an order that isn't the option's
      values: [
        { id: "optval_green", value: "green", rank: 1 },
        { id: "optval_blue", value: "blue", rank: 0 },
      ],
    },
  ],
} as HttpTypes.AdminProduct

const submit = async () => {
  fireEvent.submit(screen.getByTestId("form"))
  await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1))

  return mutateAsync.mock.calls[0][0] as HttpTypes.AdminLinkProductOptions
}

describe("ProductOptionsManageForm", () => {
  afterEach(() => {
    cleanup()
    mutateAsync.mockReset()
  })

  it("should send the rank of the options by title when they are reordered", async () => {
    render(<ProductOptionsManageForm product={product} />)

    fireEvent.click(screen.getByTestId("reverse:opt_size,opt_color"))

    const payload = await submit()

    expect(payload).toEqual({
      add: [],
      remove: [],
      update: [],
      ranks: { Color: 0, Size: 1 },
    })
  })

  it("should send the rank of the values of an exclusive option when they are reordered", async () => {
    render(<ProductOptionsManageForm product={product} />)

    fireEvent.click(screen.getByTestId("reverse:optval_large,optval_small"))

    const payload = await submit()

    expect(payload.update).toEqual([
      {
        product_option_id: "opt_size",
        add: undefined,
        remove: undefined,
        ranks: { small: 0, large: 1 },
      },
    ])
  })

  it("should not allow reordering the values of a global option", () => {
    render(<ProductOptionsManageForm product={product} />)

    expect(screen.queryByTestId("reverse:optval_green,optval_blue")).toBeNull()
  })

  it("should not send any rank when nothing is reordered", async () => {
    render(<ProductOptionsManageForm product={product} />)

    const payload = await submit()

    expect(payload).toEqual({
      add: [],
      remove: [],
      update: [],
      ranks: undefined,
    })
  })

  it("should show the values of a global option in the option's order", () => {
    render(<ProductOptionsManageForm product={product} />)

    // The first combobox picks the options, then one per option
    expect(screen.getAllByTestId("combobox").at(-1)?.textContent).toBe(
      "optval_blue,optval_green"
    )
  })

  it("should explain whether an option is exclusive or global", () => {
    render(<ProductOptionsManageForm product={product} />)

    expect(screen.getAllByTestId("tooltip").map((t) => t.title)).toEqual([
      "productOptions.manage.exclusiveOption",
      "productOptions.manage.globalOption",
    ])
  })
})
