import { getResourceType } from "../types"

describe("getResourceType", () => {
  it.each([
    ["/project/src/api/store/route.ts", "route"],
    ["/project/src/workflows/steps/step.ts", "workflow"],
    ["/project/src/subscribers/order-placed.ts", "subscriber"],
    ["/project/src/jobs/sync.ts", "job"],
    ["/project/src/modules/brand/service.ts", "module"],
    ["/project/src/lib/api/client.ts", undefined],
    ["/project/src/workflows-utils/x.ts", undefined],
    ["/project/src/constructor/x.ts", undefined],
    ["/project/api/route.ts", undefined],
    ["/elsewhere/src/api/route.ts", undefined],
  ])("should give %s the type %s", (filePath, type) => {
    expect(getResourceType(filePath, "/project")).toBe(type)
  })

  it("should read Windows paths", () => {
    jest.isolateModules(() => {
      jest.doMock("path", () => jest.requireActual("path").win32)
      const { getResourceType } = require("../types")

      expect(
        getResourceType("C:\\project\\src\\api\\store\\route.ts", "C:\\project")
      ).toBe("route")
    })
  })
})
