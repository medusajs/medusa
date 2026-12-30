import { describe, expect, test } from "vitest"
import type { OpenAPI } from "types"
import getSecuritySchemaTypeName from "../get-security-schema-type-name"

describe("getSecuritySchemaTypeName", () => {
  test.each([
    ["apiKey", "API Key"],
    ["http", "HTTP"],
    ["oauth2", "OAuth2"],
    ["openIdConnect", "OpenID Connect"],
  ])("returns the name of the %s type", (type, expected) => {
    expect(
      getSecuritySchemaTypeName({
        type,
      } as OpenAPI.OpenAPIV3.SecuritySchemeObject)
    ).toBe(expected)
  })
})
