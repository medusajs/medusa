import { SettingsTypes } from "@medusajs/framework/types"
import { mergeDefaultVisibleColumns } from "../column-merger"
import { generateEntityColumns } from "../column-generator"
import { EntityDiscoveryService } from "../entity-discovery"

jest.mock("../column-generator", () => ({
  generateEntityColumns: jest.fn(),
}))

const mockedGenerateEntityColumns = generateEntityColumns as jest.Mock

function makeColumn(
  id: string,
  defaultOrder: number,
  defaultVisible: boolean,
  computed?: SettingsTypes.ViewConfigurationColumnDTO["computed"]
): SettingsTypes.ViewConfigurationColumnDTO {
  return {
    id,
    name: id,
    field: id,
    sortable: false,
    hideable: true,
    default_visible: defaultVisible,
    data_type: "string",
    semantic_type: computed ? "computed" : "field",
    context: "display",
    ...(computed ? { computed } : {}),
    default_order: defaultOrder,
    category: computed ? "computed" : "field",
    source: { module: "order", entity: "Order" },
  }
}

function makeView(configuration: {
  visible_columns?: string[]
  column_order?: string[]
  [key: string]: unknown
}): SettingsTypes.ViewConfigurationDTO {
  return {
    id: "vconf_default",
    entity: "orders",
    name: "Default",
    user_id: null,
    is_system_default: true,
    configuration: {
      visible_columns: [],
      column_order: [],
      ...configuration,
    },
    created_at: new Date(),
    updated_at: new Date(),
  }
}

function makeDiscovery(entityName: string | null): EntityDiscoveryService {
  return {
    getEntity: jest.fn(() =>
      entityName === null ? null : { name: entityName }
    ),
  } as unknown as EntityDiscoveryService
}

describe("mergeDefaultVisibleColumns", () => {
  const generated = [
    makeColumn("id", 100, true),
    makeColumn("display_id", 200, true),
    makeColumn("customer_email", 400, true),
    makeColumn("total", 500, true),
    // New column registered after the view was saved, with an explicit
    // defaultFieldOrdering value.
    makeColumn("my_column", 660, true, {
      type: "count",
      required_fields: ["customer"],
      optional_fields: [],
    }),
    // New column without explicit ordering (850 fallback).
    makeColumn("new_col", 850, true, {
      type: "text",
      required_fields: [],
      optional_fields: [],
    }),
    // New default-hidden column: must not be merged.
    makeColumn("hidden_new", 700, false, {
      type: "text",
      required_fields: [],
      optional_fields: [],
    }),
  ]

  beforeEach(() => {
    mockedGenerateEntityColumns.mockReset()
    mockedGenerateEntityColumns.mockReturnValue(generated)
  })

  it("inserts a new default-visible column at its default-order position in a default-ordered view", () => {
    const view = makeView({
      visible_columns: ["id", "display_id", "total"],
      column_order: ["id", "display_id", "customer_email", "total"],
    })

    const merged = mergeDefaultVisibleColumns(
      makeDiscovery("Order"),
      "orders",
      view
    )

    expect(merged.configuration.column_order).toEqual([
      "id",
      "display_id",
      "customer_email",
      "total",
      "my_column",
      "new_col",
    ])
    expect(merged.configuration.visible_columns).toEqual([
      "id",
      "display_id",
      "total",
      "my_column",
      "new_col",
    ])
  })

  it("appends new columns at the end when the user reordered the view", () => {
    const view = makeView({
      visible_columns: ["total", "id"],
      column_order: ["total", "display_id", "customer_email", "id"],
    })

    const merged = mergeDefaultVisibleColumns(
      makeDiscovery("Order"),
      "orders",
      view
    )

    expect(merged.configuration.column_order).toEqual([
      "total",
      "display_id",
      "customer_email",
      "id",
      "my_column",
      "new_col",
    ])
    expect(merged.configuration.visible_columns).toEqual([
      "total",
      "id",
      "my_column",
      "new_col",
    ])
  })

  it("never re-adds a column the user explicitly hid", () => {
    // "customer_email" is in column_order but not visible: user-hidden.
    const view = makeView({
      visible_columns: ["id", "display_id", "total"],
      column_order: ["id", "customer_email", "display_id", "total"],
    })

    const merged = mergeDefaultVisibleColumns(
      makeDiscovery("Order"),
      "orders",
      view
    )

    expect(merged.configuration.column_order).toEqual([
      "id",
      "customer_email",
      "display_id",
      "total",
      "my_column",
      "new_col",
    ])
    expect(merged.configuration.visible_columns).toEqual([
      "id",
      "display_id",
      "total",
      "my_column",
      "new_col",
    ])
    expect(merged.configuration.visible_columns).not.toContain(
      "customer_email"
    )
  })

  it("places new columns at their default-order position when the view has no saved order", () => {
    const view = makeView({})

    const merged = mergeDefaultVisibleColumns(
      makeDiscovery("Order"),
      "orders",
      view
    )

    expect(merged.configuration.column_order).toEqual([
      "id",
      "display_id",
      "customer_email",
      "total",
      "my_column",
      "new_col",
    ])
    expect(merged.configuration.visible_columns).toEqual([
      "id",
      "display_id",
      "customer_email",
      "total",
      "my_column",
      "new_col",
    ])
  })

  it("does not merge default-hidden new columns", () => {
    const view = makeView({
      visible_columns: ["id"],
      column_order: ["id"],
    })

    const merged = mergeDefaultVisibleColumns(
      makeDiscovery("Order"),
      "orders",
      view
    )

    expect(merged.configuration.column_order).toEqual([
      "id",
      "display_id",
      "customer_email",
      "total",
      "my_column",
      "new_col",
    ])
    expect(merged.configuration.column_order).not.toContain("hidden_new")
    expect(merged.configuration.visible_columns).toEqual([
      "id",
      "display_id",
      "customer_email",
      "total",
      "my_column",
      "new_col",
    ])
  })

  it("returns the view unchanged when there is nothing to merge", () => {
    const view = makeView({
      visible_columns: [
        "id",
        "display_id",
        "customer_email",
        "total",
        "my_column",
        "new_col",
      ],
      column_order: [
        "id",
        "display_id",
        "customer_email",
        "total",
        "my_column",
        "new_col",
      ],
    })

    const result = mergeDefaultVisibleColumns(
      makeDiscovery("Order"),
      "orders",
      view
    )

    expect(result).toBe(view)
  })

  it("returns the view unchanged for an unknown entity", () => {
    const view = makeView({ visible_columns: ["id"], column_order: ["id"] })

    const result = mergeDefaultVisibleColumns(
      makeDiscovery(null),
      "orders",
      view
    )

    expect(result).toBe(view)
    expect(mockedGenerateEntityColumns).not.toHaveBeenCalled()
  })

  it("returns the view unchanged when entity discovery is not initialized", () => {
    mockedGenerateEntityColumns.mockReturnValue(null)
    const view = makeView({ visible_columns: ["id"], column_order: ["id"] })

    const result = mergeDefaultVisibleColumns(
      makeDiscovery("Order"),
      "orders",
      view
    )

    expect(result).toBe(view)
  })

  it("does not mutate the input view and preserves other configuration keys", () => {
    const view = makeView({
      visible_columns: ["id", "total"],
      column_order: ["id", "customer_email", "display_id", "total"],
      column_widths: { id: 120 },
      sorting: { id: "display_id", desc: false },
      search: "abc",
    })
    const snapshot = structuredClone(view)

    const merged = mergeDefaultVisibleColumns(
      makeDiscovery("Order"),
      "orders",
      view
    )

    expect(view).toEqual(snapshot)
    expect(merged).not.toBe(view)
    expect(merged.configuration.column_widths).toEqual({ id: 120 })
    expect(merged.configuration.sorting).toEqual({
      id: "display_id",
      desc: false,
    })
    expect(merged.configuration.search).toBe("abc")
    expect(merged.id).toBe(view.id)
  })
})
