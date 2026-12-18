import { externalPackages } from "../external-packages"

describe("externalPackages", () => {
  it("adds the names of MEDUSA_BUILD_BUNDLE_EXTERNAL to bundle.external, once each", () => {
    expect(
      externalPackages(["lightningcss", "pg"], {
        MEDUSA_BUILD_BUNDLE_EXTERNAL: " pg, pg-pool ,,@scope/name ",
      })
    ).toEqual(["lightningcss", "pg", "pg-pool", "@scope/name"])
  })

  it("uses either one alone", () => {
    expect(externalPackages(undefined, {})).toEqual([])
    expect(externalPackages(["pg"], {})).toEqual(["pg"])
    expect(
      externalPackages(undefined, { MEDUSA_BUILD_BUNDLE_EXTERNAL: "pg" })
    ).toEqual(["pg"])
  })
})
