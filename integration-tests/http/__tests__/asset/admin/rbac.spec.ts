import { Modules } from "@medusajs/framework/utils"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import FormData from "form-data"
import fs from "fs/promises"
import os from "os"
import path from "path"
import {
  adminHeaders,
  createAdminUser,
} from "../../../../helpers/create-admin-user"

jest.setTimeout(60000)

process.env.ENABLE_RBAC_MODULE = "true"

medusaIntegrationTestRunner({
  testSuite: ({ dbConnection, api, getContainer }) => {
    describe("Admin assets with RBAC", () => {
      const managerHeaders = { headers: {} }
      const readerHeaders = { headers: {} }
      const otherHeaders = { headers: {} }
      const uploadedFileIds: string[] = []
      let asset

      const createUserWithPolicies = async (
        headers: { headers: Record<string, string> },
        name: string,
        keys: string[]
      ) => {
        const container = getContainer()
        const rbacModule = container.resolve(Modules.RBAC)
        const role = await rbacModule.createRbacRoles({ name })
        const policies = await rbacModule.listRbacPolicies({ key: keys })
        expect(policies).toHaveLength(keys.length)

        await rbacModule.createRbacRolePolicies(
          policies.map((policy) => ({
            role_id: role.id,
            policy_id: policy.id,
          }))
        )
        await createAdminUser(dbConnection, headers, container, {
          email: `${name}@medusa.js`,
          roles: [role.id],
        })
      }

      const upload = async (headers: { headers: Record<string, string> }) => {
        const form = new FormData()
        form.append("files", Buffer.from("content"), "shirt.jpeg")

        const response = await api
          .post("/admin/uploads", form, {
            headers: { ...headers.headers, ...form.getHeaders() },
          })
          .catch((e) => e.response)
        uploadedFileIds.push(
          ...(response.data.files ?? []).map((file) => file.id)
        )
        return response
      }

      const requestAll = async (headers: {
        headers: Record<string, string>
      }) => {
        const url = `/admin/assets/${asset.id}`
        const [reference] = await getContainer()
          .resolve(Modules.FILE)
          .createAssetReferences([
            { asset_id: asset.id, reference: "brand", reference_id: "brand_1" },
          ])
        const requests = {
          list: () => api.get("/admin/assets", headers),
          create: () => upload(headers),
          retrieve: () => api.get(url, headers),
          references: () => api.get(`${url}/references`, headers),
          update: () => api.post(url, { alt_text: "A shirt" }, headers),
          deleteReference: () =>
            api.delete(`${url}/references/${reference.id}`, headers),
          delete: () => api.delete(`/admin/uploads/${asset.file_id}`, headers),
        }

        const statuses: Record<string, number> = {}
        for (const [name, request] of Object.entries(requests)) {
          statuses[name] = (await request().catch((e) => e.response)).status
        }
        return statuses
      }

      beforeEach(async () => {
        await createAdminUser(dbConnection, adminHeaders, getContainer())

        await createUserWithPolicies(managerHeaders, "file-manager", [
          "file:read",
          "file:create",
          "file:update",
          "file:delete",
        ])
        await createUserWithPolicies(readerHeaders, "file-reader", [
          "file:read",
        ])
        await createUserWithPolicies(otherHeaders, "store-reader", [
          "store:read",
        ])

        asset = (await upload(adminHeaders)).data.files[0].asset
      })

      afterAll(async () => {
        await Promise.all(
          uploadedFileIds.map((fileId) =>
            fs.rm(path.join(os.tmpdir(), "uploads", fileId), { force: true })
          )
        )
      })

      it("forbids every route to a role without file policies", async () => {
        expect(await requestAll(otherHeaders)).toEqual({
          list: 403,
          create: 403,
          retrieve: 403,
          references: 403,
          update: 403,
          deleteReference: 403,
          delete: 403,
        })
      })

      it("allows only reading with file:read", async () => {
        expect(await requestAll(readerHeaders)).toEqual({
          list: 200,
          create: 403,
          retrieve: 200,
          references: 200,
          update: 403,
          deleteReference: 403,
          delete: 403,
        })
      })

      it("allows every route to a role with all file policies", async () => {
        expect(await requestAll(managerHeaders)).toEqual({
          list: 200,
          create: 200,
          retrieve: 200,
          references: 200,
          update: 200,
          deleteReference: 200,
          delete: 200,
        })
      })
    })
  },
})
