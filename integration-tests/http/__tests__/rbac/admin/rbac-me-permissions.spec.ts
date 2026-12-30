import { Modules } from "@medusajs/framework/utils"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  adminHeaders,
  createAdminUser,
} from "../../../../helpers/create-admin-user"

jest.setTimeout(60000)

process.env.ENABLE_RBAC_MODULE = "true"

medusaIntegrationTestRunner({
  testSuite: ({ dbConnection, api, getContainer, dbUtils }) => {
    let container

    // Headers for users holding different scoped roles.
    const productManagerHeaders = { headers: { ...adminHeaders.headers } }
    const universalReaderHeaders = { headers: { ...adminHeaders.headers } }
    const productReaderHeaders = { headers: { ...adminHeaders.headers } }
    const noRolesUserHeaders = { headers: { ...adminHeaders.headers } }
    const allOperationsHeaders = { headers: { ...adminHeaders.headers } }

    // Policy IDs created in setup, used to compose roles below.
    let productReadId: string
    let customerCreateId: string

    beforeAll(async () => {
      container = getContainer()
      await createAdminUser(dbConnection, adminHeaders, container)

      const rbacModule = container.resolve(Modules.RBAC)

      // Look up an existing policy by key, or create it if absent.
      const ensurePolicy = async (params: {
        key: string
        resource: string
        operation: string
        name: string
      }) => {
        const [existing] = await rbacModule.listRbacPolicies({
          key: params.key,
        })
        if (existing) {
          return existing
        }
        const [created] = await rbacModule.createRbacPolicies([params])
        return created
      }

      // Concrete policies — these form the "universe" the endpoint expands
      // wildcard grants against.
      const productRead = await ensurePolicy({
        key: "product:read",
        resource: "product",
        operation: "read",
        name: "Read Products",
      })
      await ensurePolicy({
        key: "product:create",
        resource: "product",
        operation: "create",
        name: "Create Products",
      })
      await ensurePolicy({
        key: "product:update",
        resource: "product",
        operation: "update",
        name: "Update Products",
      })
      await ensurePolicy({
        key: "customer:read",
        resource: "customer",
        operation: "read",
        name: "Read Customers",
      })
      const customerCreate = await ensurePolicy({
        key: "customer:create",
        resource: "customer",
        operation: "create",
        name: "Create Customers",
      })

      productReadId = productRead.id
      customerCreateId = customerCreate.id

      // Wildcard grants attached to scoped roles below.
      const productWildcard = await ensurePolicy({
        key: "product:*",
        resource: "product",
        operation: "*",
        name: "Manage Products",
      })
      const universalRead = await ensurePolicy({
        key: "*:read",
        resource: "*",
        operation: "read",
        name: "Read Anything",
      })

      const operationWildcards = await Promise.all(
        ["create", "update", "delete"].map((operation) =>
          ensurePolicy({
            key: `*:${operation}`,
            resource: "*",
            operation,
            name: `${operation} anything`,
          })
        )
      )
      const allOperationsRole = await rbacModule.createRbacRoles({
        name: "All Operations",
      })
      await rbacModule.createRbacRolePolicies(
        [universalRead, ...operationWildcards].map((policy) => ({
          role_id: allOperationsRole.id,
          policy_id: policy.id,
        }))
      )
      await createAdminUser(dbConnection, allOperationsHeaders, container, {
        email: "all-operations@medusa.js",
        roles: [allOperationsRole.id],
      })

      const productManagerRole = await rbacModule.createRbacRoles({
        name: "Product Manager",
      })
      const universalReaderRole = await rbacModule.createRbacRoles({
        name: "Universal Reader",
      })
      const productReaderRole = await rbacModule.createRbacRoles({
        name: "Product Reader",
      })

      await rbacModule.createRbacRolePolicies([
        { role_id: productManagerRole.id, policy_id: productWildcard.id },
        { role_id: universalReaderRole.id, policy_id: universalRead.id },
        { role_id: productReaderRole.id, policy_id: productReadId },
      ])

      await createAdminUser(dbConnection, productManagerHeaders, container, {
        email: "product-manager@medusa.js",
        roles: [productManagerRole.id],
      })
      await createAdminUser(dbConnection, universalReaderHeaders, container, {
        email: "universal-reader@medusa.js",
        roles: [universalReaderRole.id],
      })
      await createAdminUser(dbConnection, productReaderHeaders, container, {
        email: "product-reader@medusa.js",
        roles: [productReaderRole.id],
      })
      // User with no roles linked at all — `createAdminUser` honors an empty
      // `roles` array by skipping the rbac link step.
      await createAdminUser(dbConnection, noRolesUserHeaders, container, {
        email: "no-roles@medusa.js",
        roles: [],
      })

      await dbUtils.snapshot()
    })

    afterAll(async () => {
      delete process.env.ENABLE_RBAC_MODULE
    })

    describe("GET /rbac/me/permissions", () => {
      it("returns the full universe for a super-admin (`*:*`)", async () => {
        const response = await api.get("/rbac/me/permissions", adminHeaders)

        expect(response.status).toEqual(200)
        // Super-admin should receive every concrete permission seeded above.
        expect(response.data.permissions).toEqual(
          expect.arrayContaining([
            "*:*",
            "product:read",
            "product:create",
            "product:update",
            "customer:read",
            "customer:create",
          ])
        )
      })

      it("returns `*:*` only to super admins, and no partial wildcards", async () => {
        const superAdmin = await api.get("/rbac/me/permissions", adminHeaders)

        expect(
          superAdmin.data.permissions.filter((entry) => entry.includes("*"))
        ).toEqual(["*:*"])

        for (const headers of [
          productManagerHeaders,
          universalReaderHeaders,
          productReaderHeaders,
          allOperationsHeaders,
        ]) {
          const response = await api.get("/rbac/me/permissions", headers)
          for (const entry of response.data.permissions) {
            expect(entry).not.toContain("*")
          }
        }
      })

      it("returns sorted output for deterministic ordering", async () => {
        const response = await api.get("/rbac/me/permissions", adminHeaders)

        const sorted = [...response.data.permissions].sort()
        expect(response.data.permissions).toEqual(sorted)
      })

      it("expands `resource:*` to all ops on that resource only", async () => {
        const response = await api.get(
          "/rbac/me/permissions",
          productManagerHeaders
        )

        expect(response.status).toEqual(200)
        // product:* should cover every product:op in the universe.
        expect(response.data.permissions).toEqual(
          expect.arrayContaining([
            "product:read",
            "product:create",
            "product:update",
          ])
        )
        // ...but never reach into a different resource.
        expect(response.data.permissions).not.toContain("customer:read")
        expect(response.data.permissions).not.toContain("customer:create")
      })

      it("expands `*:op` to that op on every resource in the universe", async () => {
        const response = await api.get(
          "/rbac/me/permissions",
          universalReaderHeaders
        )

        expect(response.status).toEqual(200)
        // *:read should grant read on each resource that has a read entry.
        expect(response.data.permissions).toEqual(
          expect.arrayContaining(["product:read", "customer:read"])
        )
        // ...and nothing else.
        expect(response.data.permissions).not.toContain("product:create")
        expect(response.data.permissions).not.toContain("customer:create")
      })

      it("returns only the literal grant for an exact-match holder", async () => {
        const response = await api.get(
          "/rbac/me/permissions",
          productReaderHeaders
        )

        expect(response.status).toEqual(200)
        expect(response.data.permissions).toEqual(["product:read"])
      })

      it("returns the actor's assigned roles", async () => {
        const response = await api.get(
          "/rbac/me/permissions",
          productReaderHeaders
        )

        expect(response.status).toEqual(200)
        expect(response.data.roles).toEqual([
          { id: expect.stringMatching(/^role_/), name: "Product Reader" },
        ])
      })

      it("returns an empty array when the actor has no roles", async () => {
        const response = await api.get(
          "/rbac/me/permissions",
          noRolesUserHeaders
        )

        expect(response.status).toEqual(200)
        expect(response.data.permissions).toEqual([])
        expect(response.data.roles).toEqual([])
        expect(response.data.covered_roles).toEqual([])
      })

      it("covers roles whose grants the actor's permissions encompass, without assignment", async () => {
        // The super-admin (`*:*`) is not assigned any of the roles created in
        // setup, but their permissions encompass all of them.
        const response = await api.get("/rbac/me/permissions", adminHeaders)

        expect(response.status).toEqual(200)
        expect(response.data.covered_roles).toEqual(
          expect.arrayContaining([
            "Product Manager",
            "Product Reader",
            "Universal Reader",
          ])
        )
      })

      it("always covers the actor's own assigned roles, and no partial supersets", async () => {
        const response = await api.get(
          "/rbac/me/permissions",
          productReaderHeaders
        )

        expect(response.status).toEqual(200)
        // Assigned role is covered by definition.
        expect(response.data.covered_roles).toContain("Product Reader")
        // product:read alone covers neither product:* nor *:read roles.
        expect(response.data.covered_roles).not.toContain("Product Manager")
        expect(response.data.covered_roles).not.toContain("Universal Reader")
      })

      it("covers the super admin role only for `*:*` holders", async () => {
        const superAdmin = await api.get("/rbac/me/permissions", adminHeaders)
        expect(superAdmin.data.covered_roles).toContain("Super Admin")

        const allOperations = await api.get(
          "/rbac/me/permissions",
          allOperationsHeaders
        )
        expect(allOperations.data.permissions).not.toContain("*:*")
        expect(allOperations.data.covered_roles).not.toContain("Super Admin")
      })

      it("treats a role without policies as covered by no one", async () => {
        const rbacModule = container.resolve(Modules.RBAC)
        const [existing] = await rbacModule.listRbacRoles({
          name: "Empty Role",
        })
        if (!existing) {
          await rbacModule.createRbacRoles({ name: "Empty Role" })
        }

        const response = await api.get("/rbac/me/permissions", adminHeaders)

        // Even the super-admin does not cover a role with no grants — an
        // empty role must not open its guards to all actors.
        expect(response.data.covered_roles).not.toContain("Empty Role")
      })

      it("includes resources persisted at runtime in the universe", async () => {
        // Simulate a plugin- or admin-created policy for a resource not known
        // at build time. A super-admin (`*:*`) should pick it up because the
        // route unions the global `Policy` registry with rbac_policy rows.
        const rbacModule = container.resolve(Modules.RBAC)
        const [existing] = await rbacModule.listRbacPolicies({
          key: "shipment:dispatch",
        })
        if (!existing) {
          await rbacModule.createRbacPolicies([
            {
              key: "shipment:dispatch",
              resource: "shipment",
              operation: "dispatch",
              name: "Dispatch Shipments",
            },
          ])
        }

        const response = await api.get("/rbac/me/permissions", adminHeaders)

        expect(response.data.permissions).toContain("shipment:dispatch")
      })

      it("aggregates grants when an actor holds multiple roles", async () => {
        const rbacModule = container.resolve(Modules.RBAC)

        // Two scoped roles: one grants product:read, the other customer:create.
        // The aggregation rule under test is that an actor holding both ends
        // up with the union of their grants in the response.
        const productReaderOnly = await rbacModule.createRbacRoles({
          name: "Product Reader Only",
        })
        const customerCreatorOnly = await rbacModule.createRbacRoles({
          name: "Customer Creator Only",
        })
        await rbacModule.createRbacRolePolicies([
          { role_id: productReaderOnly.id, policy_id: productReadId },
          { role_id: customerCreatorOnly.id, policy_id: customerCreateId },
        ])

        const multiRoleHeaders = { headers: { ...adminHeaders.headers } }
        await createAdminUser(dbConnection, multiRoleHeaders, container, {
          email: "multi-role@medusa.js",
          roles: [productReaderOnly.id, customerCreatorOnly.id],
        })

        const response = await api.get("/rbac/me/permissions", multiRoleHeaders)

        expect(response.status).toEqual(200)
        expect(response.data.permissions).toEqual(
          expect.arrayContaining(["product:read", "customer:create"])
        )
        // No grants beyond what the two roles provide.
        expect(response.data.permissions).not.toContain("product:create")
        expect(response.data.permissions).not.toContain("customer:read")

        // Both roles are returned, sorted by name.
        expect(response.data.roles.map((role) => role.name)).toEqual([
          "Customer Creator Only",
          "Product Reader Only",
        ])
      })
    })
  },
})
