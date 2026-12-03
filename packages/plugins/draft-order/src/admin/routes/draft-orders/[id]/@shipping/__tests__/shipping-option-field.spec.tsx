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
  it("loads order shipping options and shows choices for the location and profile", async () => {
    const option = (name: string, location: string, profile: string) => ({
      id: name,
      name,
      shipping_profile_id: profile,
      service_zone: { fulfillment_set: { location: { id: location } } },
      rules: [],
    })
    const result = {
      shipping_options: [
        option("US shipping", "location_1", "profile_1"),
        option("Other location", "location_2", "profile_1"),
        option("Other profile", "location_1", "profile_2"),
        {
          ...option("Return shipping", "location_1", "profile_1"),
          rules: [{ attribute: "is_return", value: "true" }],
        },
      ],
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

    expect(sdk.admin.order.listShippingOptions).toHaveBeenCalledWith("order_1")
    expect(html).toContain("US shipping")
    expect(html).not.toContain("Other location")
    expect(html).not.toContain("Other profile")
    expect(html).not.toContain("Return shipping")
  })
})
