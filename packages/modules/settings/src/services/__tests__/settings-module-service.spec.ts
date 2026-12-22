import { SettingsTypes } from "@medusajs/framework/types"
import SettingsModuleService from "../settings-module-service"
import { EntityDiscoveryService } from "@/utils"

jest.mock("../../utils/column-generator", () => ({
  generateEntityColumns: jest.fn(),
}))

import { generateEntityColumns } from "../../utils/column-generator"

const mockedGenerateEntityColumns = generateEntityColumns as jest.Mock

type TestableService = SettingsModuleService & {
  withMergedDefaultColumns_: (
    view: SettingsTypes.ViewConfigurationDTO,
    entity: string
  ) => SettingsTypes.ViewConfigurationDTO
  entityDiscoveryService_: EntityDiscoveryService
}

function makeColumn(
  id: string,
  defaultOrder: number,
  defaultVisible: boolean
): SettingsTypes.ViewConfigurationColumnDTO {
  return {
    id,
    name: id,
    field: id,
    sortable: false,
    hideable: true,
    default_visible: defaultVisible,
    data_type: "string",
    semantic_type: "computed",
    context: "display",
    default_order: defaultOrder,
    category: "computed",
    source: { module: "order", entity: "Order" },
  }
}

function makeView(isSystemDefault: boolean): SettingsTypes.ViewConfigurationDTO {
  return {
    id: "vconf_1",
    entity: "orders",
    name: isSystemDefault ? "Default" : "My view",
    user_id: isSystemDefault ? null : "use_1",
    is_system_default: isSystemDefault,
    configuration: {
      visible_columns: ["id", "total"],
      column_order: ["id", "total"],
    },
    created_at: new Date(),
    updated_at: new Date(),
  }
}

function makeService(
  discovery: EntityDiscoveryService
): TestableService {
  const service = new SettingsModuleService(
    {
      baseRepository: {},
      viewConfigurationService: {},
      propertyLabelService: {},
      layoutConfigurationService: {},
    } as never,
    {},
    {} as never
  ) as TestableService
  service.entityDiscoveryService_ = discovery
  return service
}

describe("SettingsModuleService view configuration merging", () => {
  beforeEach(() => {
    mockedGenerateEntityColumns.mockReset()
  })

  it("leaves personal views unchanged", () => {
    mockedGenerateEntityColumns.mockReturnValue([
      makeColumn("my_column", 660, true),
    ])
    const service = makeService(
      {
        getEntity: () => ({ name: "Order" }),
      } as unknown as EntityDiscoveryService
    )
    const view = makeView(false)

    expect(service.withMergedDefaultColumns_(view, "orders")).toBe(view)
    expect(mockedGenerateEntityColumns).not.toHaveBeenCalled()
  })

  it("merges new default-visible columns into system default views", () => {
    mockedGenerateEntityColumns.mockReturnValue([
      makeColumn("id", 100, true),
      makeColumn("total", 500, true),
      makeColumn("my_column", 660, true),
    ])
    const service = makeService(
      {
        getEntity: () => ({ name: "Order" }),
      } as unknown as EntityDiscoveryService
    )
    const view = makeView(true)

    const merged = service.withMergedDefaultColumns_(view, "orders")

    expect(merged.configuration.column_order).toEqual([
      "id",
      "total",
      "my_column",
    ])
    expect(merged.configuration.visible_columns).toEqual([
      "id",
      "total",
      "my_column",
    ])
    // The stored view is not mutated.
    expect(view.configuration.column_order).toEqual(["id", "total"])
  })

  it("returns the view when discovery cannot resolve the entity", () => {
    const service = makeService(
      {
        getEntity: () => null,
      } as unknown as EntityDiscoveryService
    )
    const view = makeView(true)

    expect(service.withMergedDefaultColumns_(view, "orders")).toBe(view)
    expect(mockedGenerateEntityColumns).not.toHaveBeenCalled()
  })
})
