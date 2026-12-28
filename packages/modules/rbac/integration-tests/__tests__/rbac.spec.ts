import { IRbacModuleService } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  LicenseFeature,
  Module,
  Modules,
  WILDCARD,
} from "@medusajs/framework/utils"
import {
  MockEventBusService,
  moduleIntegrationTestRunner,
  testLicense,
} from "@medusajs/test-utils"
import { RbacModuleService } from "@services"

jest.setTimeout(30000)

moduleIntegrationTestRunner<IRbacModuleService>({
  moduleName: Modules.RBAC,
  debug: true,
  moduleOptions: {},
  injectedDependencies: {
    [Modules.EVENT_BUS]: new MockEventBusService(),
    [ContainerRegistrationKeys.LICENSE]: testLicense([LicenseFeature.RBAC]),
  },
  testSuite: ({ service }) => {
    it.skip(`should export the appropriate linkable configuration`, () => {
      const linkable = Module(Modules.RBAC, {
        service: RbacModuleService,
      }).linkable

      expect(Object.keys(linkable)).toEqual([
        "rbacRole",
        "rbacPolicy",
        "rbacRolePolicy",
      ])

      Object.keys(linkable).forEach((key) => {
        delete linkable[key].toJSON
      })

      expect(linkable).toEqual({
        rbacRole: {
          id: {
            linkable: "rbac_role_id",
            entity: "RbacRole",
            primaryKey: "id",
            serviceName: "rbac",
            field: "rbacRole",
          },
        },
        rbacPolicy: {
          id: {
            linkable: "rbac_policy_id",
            entity: "RbacPolicy",
            primaryKey: "id",
            serviceName: "rbac",
            field: "rbacPolicy",
          },
        },
        rbacRolePolicy: {
          id: {
            linkable: "rbac_role_policy_id",
            entity: "RbacRolePolicy",
            primaryKey: "id",
            serviceName: "rbac",
            field: "rbacRolePolicy",
          },
        },
      })
    })

    describe("RBAC Module Service", () => {
      describe("role assignments", () => {
        it("rejects a duplicate unscoped assignment", async () => {
          const role = await service.createRbacRoles({ name: "Duplicate" })
          const assignment = {
            role_id: role.id,
            reference: "user",
            reference_id: "user_1",
          }

          await service.createRbacRoleAssignments(assignment)
          await expect(
            service.createRbacRoleAssignments(assignment)
          ).rejects.toThrow()

          const assignments = await service.listRbacRoleAssignments({
            role_id: role.id,
          })
          expect(assignments).toHaveLength(1)
        })

        it("allows the same role on the same reference in different scopes", async () => {
          const role = await service.createRbacRoles({ name: "Scoped" })

          await service.createRbacRoleAssignments([
            {
              role_id: role.id,
              reference: "user",
              reference_id: "user_1",
              scope: "organization",
              scope_id: "org_1",
            },
            {
              role_id: role.id,
              reference: "user",
              reference_id: "user_1",
              scope: "organization",
              scope_id: "org_2",
            },
            { role_id: role.id, reference: "user", reference_id: "user_1" },
          ])

          const assignments = await service.listRbacRoleAssignments({
            role_id: role.id,
          })
          expect(assignments).toHaveLength(3)
        })
      })

      it("should create and manage roles and policies", async () => {
        // Create a custom policy
        const customPolicy = await service.createRbacPolicies({
          key: "read:product",
          resource: "product",
          operation: "read",
          name: "Read Products",
          description: "Permission to read products",
        })

        expect(customPolicy.id).toBeDefined()
        expect(customPolicy.key).toBe("read:product")
        expect(customPolicy.resource).toBe("product")
        expect(customPolicy.operation).toBe("read")

        // Create a custom role
        const customRole = await service.createRbacRoles({
          name: "Product Viewer",
          description: "Can view products",
        })

        expect(customRole.id).toBeDefined()
        expect(customRole.name).toBe("Product Viewer")

        // Link policy to role
        const rolePolicyLink = await service.createRbacRolePolicies({
          role_id: customRole.id,
          policy_id: customPolicy.id,
        })

        expect(rolePolicyLink.id).toBeDefined()
        expect(rolePolicyLink.role_id).toBe(customRole.id)
        expect(rolePolicyLink.policy_id).toBe(customPolicy.id)

        // Verify the link
        const roleWithPolicies = await service.listRbacRoles(
          {
            id: customRole.id,
          },
          { relations: ["policies"] }
        )

        expect(roleWithPolicies).toHaveLength(1)
        expect(roleWithPolicies[0].policies).toHaveLength(1)
        expect(roleWithPolicies[0].policies![0].key).toBe("read:product")
      })

      it("should list policies for role", async () => {
        // Create role and policy
        const role = await service.createRbacRoles({
          name: "Test Role",
          description: "Test role for listing policies",
        })

        const policy = await service.createRbacPolicies({
          key: "test:action",
          resource: "test",
          operation: "test",
          name: "Test Policy",
          description: "Test policy",
        })

        // Link them
        await service.createRbacRolePolicies({
          role_id: role.id,
          policy_id: policy.id,
        })

        // List policies for role
        const policies = await service.listPoliciesForRole(role.id)

        expect(policies).toHaveLength(1)
        expect(policies[0].key).toBe("test:action")
        expect(policies[0].resource).toBe("test")
        expect(policies[0].operation).toBe("test")
      })

      it("should handle soft delete and restore", async () => {
        // Create a role
        const role = await service.createRbacRoles({
          name: "Test Role",
          description: "Test role for soft delete",
        })

        // Soft delete the role
        await service.softDeleteRbacRoles(role.id)

        // Verify it's soft deleted
        const deletedRoles = await service.listRbacRoles(
          {
            id: role.id,
          },
          { withDeleted: true }
        )

        expect(deletedRoles).toHaveLength(1)
        expect(deletedRoles[0].deleted_at).toBeDefined()

        // Try to list without deleted - should not appear
        const activeRoles = await service.listRbacRoles({
          id: role.id,
        })

        expect(activeRoles).toHaveLength(0)

        // Restore the role
        await service.restoreRbacRoles(role.id)

        // Verify it's restored
        const restoredRoles = await service.listRbacRoles({
          id: role.id,
        })

        expect(restoredRoles).toHaveLength(1)
        expect(restoredRoles[0].deleted_at).toBeNull()
      })

      it("should prevent duplicate creation", async () => {
        // Create a role
        const role = await service.createRbacRoles({
          name: "Test Role",
          description: "Test role for duplicate prevention",
        })

        // Try to create another role with the same ID - should fail
        await expect(
          service.createRbacRoles({
            id: role.id,
            name: "Duplicate Role",
            description: "This should not be created",
          })
        ).rejects.toThrow()

        // Still only one role should exist
        const roles = await service.listRbacRoles({
          id: role.id,
        })

        expect(roles).toHaveLength(1)
        expect(roles[0].name).toBe("Test Role") // Original name preserved
      })

      it("should verify super admin role structure", async () => {
        // Check if the super admin role was created
        const existingSuperAdminRoles = await service.listRbacRoles()

        expect(existingSuperAdminRoles).toHaveLength(1)
        expect(existingSuperAdminRoles[0].name).toBe("Super Admin")
        expect(existingSuperAdminRoles[0].description).toBe(
          "Super admin role with full access to all resources and operations"
        )

        // Check if the wildcard policy was created
        const existingWildcardPolicies = await service.listRbacPolicies({
          key: `${WILDCARD}:${WILDCARD}`,
        })

        expect(existingWildcardPolicies).toHaveLength(1)
        expect(existingWildcardPolicies[0].key).toBe("*:*")
        expect(existingWildcardPolicies[0].resource).toBe("*")
        expect(existingWildcardPolicies[0].operation).toBe("*")
        expect(existingWildcardPolicies[0].name).toBe("Super Admin")
        expect(existingWildcardPolicies[0].description).toBe(
          "Super admin policy with full access to all resources and operations"
        )

        // Check if the role-policy link was created
        const existingRolePolicyLinks = await service.listRbacRolePolicies()

        expect(existingRolePolicyLinks).toHaveLength(1)
        expect(existingRolePolicyLinks[0]).toEqual(
          expect.objectContaining({
            role_id: expect.any(String),
            policy_id: expect.any(String),
          })
        )

        // Verify the role has the wildcard policy
        const roleWithPolicies = await service.listRbacRoles(
          {
            id: "role_super_admin",
          },
          { relations: ["policies"] }
        )

        expect(roleWithPolicies).toHaveLength(1)
        expect(roleWithPolicies[0].policies).toHaveLength(1)
        expect(roleWithPolicies[0].policies![0].resource).toBe("*")
        expect(roleWithPolicies[0].policies![0].operation).toBe("*")
        expect(roleWithPolicies[0].policies![0].key).toBe("*:*")
      })

      it("should sync the core policies on module init", async () => {
        const corePolicies = await service.listRbacPolicies({
          key: ["product:read", "customer_address:update"],
        })

        const corePoliciesByKey = new Map(corePolicies.map((p) => [p.key, p]))

        expect(corePoliciesByKey.get("product:read")).toMatchObject({
          resource: "product",
          operation: "read",
          name: "ReadProduct",
          description: "Read Product",
        })
        expect(corePoliciesByKey.get("customer_address:update")).toMatchObject({
          resource: "customer_address",
          operation: "update",
          name: "UpdateCustomerAddress",
          description: "Update CustomerAddress",
        })
      })

      it("should not seed core policies that guard nothing", async () => {
        const policies = await service.listRbacPolicies({
          resource: "workflow_execution",
        })

        expect(policies.map((p) => p.operation).sort()).toEqual([
          "delete",
          "read",
          "update",
        ])
      })

      it("should upsert roles correctly", async () => {
        // Create a new role
        const newRole = await service.createRbacRoles([
          {
            name: "Test Role",
            description: "Test role description",
          },
        ])

        expect(newRole[0].id).toBeDefined()
        expect(newRole[0].name).toBe("Test Role")
        expect(newRole[0].description).toBe("Test role description")

        // Update the same role
        const updatedRoles = await service.updateRbacRoles([
          {
            id: newRole[0].id,
            name: "Updated Test Role",
            description: "Updated test role description",
          },
        ])

        expect(updatedRoles[0].id).toBe(newRole[0].id)
        expect(updatedRoles[0].name).toBe("Updated Test Role")
        expect(updatedRoles[0].description).toBe(
          "Updated test role description"
        )

        // Verify only one role exists
        const roles = await service.listRbacRoles({
          id: newRole[0].id,
        })

        expect(roles).toHaveLength(1)
        expect(roles[0].name).toBe("Updated Test Role")
      })
    })
  },
})
