import { describe, expect, it, jest } from "@jest/globals"
import { renderToStaticMarkup } from "react-dom/server"

jest.mock("react-hook-form", () => ({
  ...jest.requireActual<typeof import("react-hook-form")>("react-hook-form"),
  useWatch: () => "location_1",
}))
jest.mock("@tanstack/react-query", () => ({
  ...jest.requireActual<typeof import("@tanstack/react-query")>(
    "@tanstack/react-query"
  ),
  useQuery: jest.fn(),
}))
jest.mock("../../../../../lib/queries/sdk", () => ({
  sdk: { admin: { order: { listShippingOptions: jest.fn() } } },
}))
jest.mock("../../../../../components/common/form", () => {
  const Pass = ({ children }: { children: React.ReactNode }) => <>{children}</>
  return {
    Form: {
      Field: ({ render }: any) => render({ field: {} }),
      Item: Pass,
      Label: Pass,
      Hint: Pass,
      Control: Pass,
    },
  }
})
jest.mock("../../../../../components/inputs/combobox", () => ({
  Combobox: ({ options }: any) => (
    <div>{options.map((option: any) => option.label).join(",")}</div>
  ),
}))

const { useQuery } = require("@tanstack/react-query")
const { sdk } = require("../../../../../lib/queries/sdk")
const { ShippingOptionField } = require("../page")

describe("ShippingOptionField", () => {
  it("requests the order's shipping options for the location and profile", async () => {
    const result = {
      shipping_options: [{ id: "so_1", name: "US shipping" }],
    }
    sdk.admin.order.listShippingOptions.mockResolvedValue(result)
    useQuery.mockReturnValue({ data: result, isFetching: false })

    const html = renderToStaticMarkup(
      <ShippingOptionField
        shippingProfileId="profile_1"
        preview={{ id: "order_1" } as any}
        control={{} as any}
      />
    )
    await useQuery.mock.calls[0][0].queryFn()

    expect(sdk.admin.order.listShippingOptions).toHaveBeenCalledWith(
      "order_1",
      { stock_location_id: "location_1", shipping_profile_id: "profile_1" }
    )
    expect(html).toContain("US shipping")
  })
})
