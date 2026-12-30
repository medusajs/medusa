import { describe, expect, it } from "vitest"
import { getEnterpriseFeatureName, getEnterpriseNotice } from "../enterprise.js"

describe("getEnterpriseNotice", () => {
  it.each([
    ["rbac", "role-based access control feature"],
    ["audit", "audit logs feature"],
  ])("adds a notice for %s", (name, featureName) => {
    expect(getEnterpriseNotice(name)).toBe(
      `<EnterpriseNotice featureName="${featureName}" />\n\n`
    )
  })

  it("doesn't add a notice for other features", () => {
    expect(getEnterpriseNotice("cart")).toBe("")
    expect(getEnterpriseFeatureName("cart")).toBe("cart")
  })
})
