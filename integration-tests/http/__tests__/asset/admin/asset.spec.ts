import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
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

const uploadDir = path.join(os.tmpdir(), "uploads")

const getUploadReq = (files: { name: string; content: string }[]) => {
  const form = new FormData()
  files.forEach((file) => {
    form.append("files", Buffer.from(file.content), file.name)
  })

  return {
    form,
    meta: { headers: { ...adminHeaders.headers, ...form.getHeaders() } },
  }
}

const fileExists = (fileId: string) =>
  fs.access(path.join(uploadDir, fileId)).then(
    () => true,
    () => false
  )

medusaIntegrationTestRunner({
  testSuite: ({ dbConnection, getContainer, api, dbUtils }) => {
    const uploadedFileIds: string[] = []

    const upload = async (files: { name: string; content: string }[]) => {
      const { form, meta } = getUploadReq(files)
      const response = await api.post("/admin/uploads", form, meta)
      uploadedFileIds.push(...response.data.files.map((file) => file.id))
      return response
    }

    // The asset is retrieved to have the same fields as the asset routes' responses.
    const createAsset = async (name = "shirt.jpeg") => {
      const { data } = await upload([{ name, content: "content" }])
      const { id } = data.files[0].asset
      return (await api.get(`/admin/assets/${id}`, adminHeaders)).data.asset
    }

    const createReferences = async (
      assetId: string,
      reference: string,
      ids: string[]
    ) =>
      await getContainer()
        .resolve(Modules.FILE)
        .createAssetReferences(
          ids.map((id) => ({ asset_id: assetId, reference, reference_id: id }))
        )

    beforeAll(async () => {
      await createAdminUser(dbConnection, adminHeaders, getContainer())

      await dbUtils.snapshot()
    })

    afterAll(async () => {
      // The directory is shared with other specs, so only this one's files are removed.
      await Promise.all(
        uploadedFileIds.map((fileId) =>
          fs.rm(path.join(uploadDir, fileId), { force: true })
        )
      )
    })

    describe("POST /admin/uploads", () => {
      it("uploads files and returns the asset that records each, in order", async () => {
        const response = await upload([
          { name: "first.jpeg", content: "first" },
          { name: "café.png", content: "second file" },
        ])

        expect(response.status).toEqual(200)

        const { files } = response.data
        expect(files).toEqual([
          {
            id: expect.any(String),
            url: expect.stringContaining("/static/"),
            asset: expect.objectContaining({
              id: expect.stringMatching(/^asset_/),
              file_id: files[0].id,
              url: files[0].url,
              filename: "first.jpeg",
              mime_type: "image/jpeg",
              size: 5,
              access: "public",
              alt_text: null,
              metadata: null,
            }),
          },
          {
            id: expect.any(String),
            url: expect.stringContaining("/static/"),
            asset: expect.objectContaining({
              file_id: files[1].id,
              filename: "café.png",
              mime_type: "image/png",
              size: 11,
            }),
          },
        ])
        expect(await fileExists(files[0].id)).toEqual(true)

        const { data } = await api.get(
          "/admin/assets?order=-filename",
          adminHeaders
        )
        expect(data.assets.map((asset) => asset.id)).toEqual(
          files.map((file) => file.asset.id)
        )
      })

      it("rejects a request without files", async () => {
        const { form, meta } = getUploadReq([])
        form.append("name", "not a file")

        const { response } = await api
          .post("/admin/uploads", form, meta)
          .catch((e) => e)

        expect(response.status).toEqual(400)
        expect(response.data).toEqual(
          expect.objectContaining({
            type: "invalid_data",
            message: "No files were uploaded",
          })
        )
      })
    })

    describe("GET /admin/uploads/:id", () => {
      it("retrieves a file with its asset", async () => {
        const [file] = (await upload([{ name: "a.jpeg", content: "a" }])).data
          .files

        const response = await api.get(
          `/admin/uploads/${file.id}`,
          adminHeaders
        )

        expect(response.status).toEqual(200)
        expect(response.data).toEqual({ file })
      })

      it("retrieves an untracked file without an asset", async () => {
        const file = await getContainer().resolve(Modules.FILE).createFiles({
          filename: "chunk.json",
          mimeType: "application/json",
          content: "{}",
          access: "public",
          track: false,
        })
        uploadedFileIds.push(file.id)

        const response = await api.get(
          `/admin/uploads/${file.id}`,
          adminHeaders
        )

        expect(response.data).toEqual({
          file: { id: file.id, url: file.url, asset: null },
        })
      })
    })

    describe("GET /admin/assets", () => {
      let assets
      let activeProviderId

      beforeEach(async () => {
        const { data } = await upload([
          { name: "red-shirt.jpeg", content: "red" },
          { name: "blue-shirt.png", content: "blue" },
          { name: "manual.pdf", content: "manual" },
        ])
        assets = data.files.map((file) => file.asset)
        activeProviderId = assets[0].provider_id
      })

      it("lists assets with pagination and ordering", async () => {
        const response = await api.get(
          "/admin/assets?limit=2&offset=1&order=filename",
          adminHeaders
        )

        expect(response.status).toEqual(200)
        expect(response.data).toEqual({
          assets: [
            expect.objectContaining({ filename: "manual.pdf" }),
            expect.objectContaining({
              filename: "red-shirt.jpeg",
              provider_id: activeProviderId,
            }),
          ],
          count: 3,
          limit: 2,
          offset: 1,
          active_provider_id: activeProviderId,
        })
      })

      it("searches by filename and alternative text", async () => {
        await api.post(
          `/admin/assets/${assets[2].id}`,
          { alt_text: "How to wash a shirt" },
          adminHeaders
        )

        const byBoth = await api.get(
          "/admin/assets?q=shirt&order=filename",
          adminHeaders
        )
        expect(byBoth.data.count).toEqual(3)

        const byFilename = await api.get("/admin/assets?q=blue", adminHeaders)
        expect(byFilename.data.assets.map((a) => a.id)).toEqual([assets[1].id])
      })

      it.each([
        ["id", () => `id[]=${assets[0].id}&id[]=${assets[1].id}`, 2],
        ["mime_type", () => "mime_type=application/pdf", 1],
        ["a mime_type pattern", () => "mime_type[$like]=image/%25", 2],
        ["access", () => "access=private", 0],
        ["provider_id", () => `provider_id=${activeProviderId}`, 3],
        [
          "another provider_id",
          () => "provider_id[$ne]=" + activeProviderId,
          0,
        ],
        ["created_at", () => "created_at[$gt]=2000-01-01", 3],
        ["updated_at", () => "updated_at[$lt]=2000-01-01", 0],
        [
          "$or",
          () => `$or[0][mime_type]=application/pdf&$or[1][id]=${assets[0].id}`,
          2,
        ],
      ])("filters by %s", async (_, getQuery, expected) => {
        const response = await api.get(
          `/admin/assets?${getQuery()}`,
          adminHeaders
        )

        expect(response.status).toEqual(200)
        expect(response.data.count).toEqual(expected)
      })
    })

    describe("GET /admin/assets/:id", () => {
      it("retrieves an asset", async () => {
        const asset = await createAsset()

        const response = await api.get(
          `/admin/assets/${asset.id}`,
          adminHeaders
        )

        expect(response.status).toEqual(200)
        expect(response.data).toEqual({
          asset: {
            id: expect.stringMatching(/^asset_/),
            file_id: asset.file_id,
            provider_id: expect.any(String),
            url: expect.stringContaining("/static/"),
            filename: "shirt.jpeg",
            mime_type: "image/jpeg",
            size: 7,
            access: "public",
            alt_text: null,
            metadata: null,
            created_at: expect.any(String),
            updated_at: expect.any(String),
            reference_counts: {},
          },
          active_provider_id: asset.provider_id,
        })
      })

      it("returns 404 for a missing asset", async () => {
        const { response } = await api
          .get("/admin/assets/asset_missing", adminHeaders)
          .catch((e) => e)

        expect(response.status).toEqual(404)
        expect(response.data.message).toEqual(
          "Asset id not found: asset_missing"
        )
      })
    })

    describe("POST /admin/assets/:id", () => {
      it("updates only the filename, alternative text, and metadata", async () => {
        const asset = await createAsset()

        const response = await api.post(
          `/admin/assets/${asset.id}`,
          {
            filename: "renamed.jpeg",
            alt_text: "A red shirt",
            metadata: { photographer: "Ada" },
          },
          adminHeaders
        )

        expect(response.status).toEqual(200)
        expect(response.data).toEqual({
          asset: {
            ...asset,
            filename: "renamed.jpeg",
            alt_text: "A red shirt",
            metadata: { photographer: "Ada" },
            updated_at: expect.any(String),
          },
          active_provider_id: asset.provider_id,
        })
      })

      it("rejects other fields", async () => {
        const asset = await createAsset()

        const { response } = await api
          .post(
            `/admin/assets/${asset.id}`,
            { url: "https://example.com/other.jpeg" },
            adminHeaders
          )
          .catch((e) => e)

        expect(response.status).toEqual(400)
        expect(response.data.message).toContain("url")
      })

      it("returns 404 for a missing asset", async () => {
        const { response } = await api
          .post(
            "/admin/assets/asset_missing",
            { alt_text: "A red shirt" },
            adminHeaders
          )
          .catch((e) => e)

        expect(response.status).toEqual(404)
      })
    })

    describe("DELETE /admin/uploads/:id", () => {
      it("deletes the file and its asset", async () => {
        const asset = await createAsset()

        const response = await api.delete(
          `/admin/uploads/${asset.file_id}`,
          adminHeaders
        )

        expect(response.status).toEqual(200)
        expect(response.data).toEqual({
          id: asset.file_id,
          object: "file",
          deleted: true,
        })
        expect(await fileExists(asset.file_id)).toEqual(false)

        const { response: error } = await api
          .get(`/admin/assets/${asset.id}`, adminHeaders)
          .catch((e) => e)
        expect(error.status).toEqual(404)
      })

      it("rejects deleting a file stored by another provider", async () => {
        const asset = await createAsset()
        const knex = getContainer().resolve(
          ContainerRegistrationKeys.PG_CONNECTION
        )
        await knex("asset")
          .where({ id: asset.id })
          .update({ provider_id: "s3_s3" })

        const { response } = await api
          .delete(`/admin/uploads/${asset.file_id}`, adminHeaders)
          .catch((e) => e)

        expect(response.status).toEqual(400)
        expect(response.data.type).toEqual("not_allowed")
        expect(response.data.message).toContain(`${asset.id} (stored by s3_s3)`)

        const { data } = await api.get(
          `/admin/assets/${asset.id}`,
          adminHeaders
        )
        expect(data.asset.provider_id).toEqual("s3_s3")
        expect(data.active_provider_id).toEqual(asset.provider_id)
        expect(await fileExists(asset.file_id)).toEqual(true)
      })

      it("rejects deleting a file in use", async () => {
        const asset = await createAsset()
        await createReferences(asset.id, "brand", ["brand_1"])

        const { response } = await api
          .delete(`/admin/uploads/${asset.file_id}`, adminHeaders)
          .catch((e) => e)

        expect(response.status).toEqual(400)
        expect(response.data.message).toEqual(
          `The file "shirt.jpeg" can't be deleted because it's used by 1 brand. Remove it from them first.`
        )
        expect(await fileExists(asset.file_id)).toEqual(true)
      })
    })

    describe("GET /admin/assets/:id/references", () => {
      it("returns an empty list for an asset without references", async () => {
        const asset = await createAsset()

        const response = await api.get(
          `/admin/assets/${asset.id}/references`,
          adminHeaders
        )

        expect(response.status).toEqual(200)
        expect(response.data).toEqual({
          references: [],
          count: 0,
          offset: 0,
          limit: 50,
        })
      })

      it("paginates and filters the references of the asset only", async () => {
        const asset = await createAsset()
        const otherAsset = await createAsset("other.jpeg")
        await createReferences(asset.id, "brand", ["brand_1", "brand_2"])
        await createReferences(asset.id, "banner", ["banner_1"])
        await createReferences(otherAsset.id, "brand", ["brand_1"])
        const url = `/admin/assets/${asset.id}/references`

        const page = await api.get(
          `${url}?limit=1&offset=1&order=reference_id`,
          adminHeaders
        )
        expect(page.data).toEqual({
          references: [
            {
              id: expect.stringMatching(/^assetref_/),
              asset_id: asset.id,
              reference: "brand",
              reference_id: "brand_1",
              created_at: expect.any(String),
            },
          ],
          count: 3,
          offset: 1,
          limit: 1,
        })

        const filtered = await api.get(`${url}?reference=banner`, adminHeaders)
        expect(filtered.data.references).toEqual([
          expect.objectContaining({ reference_id: "banner_1" }),
        ])

        const several = await api.get(
          `${url}?reference[]=banner&reference[]=brand`,
          adminHeaders
        )
        expect(several.data.count).toEqual(3)
      })

      it("returns no references for a missing asset", async () => {
        const response = await api.get(
          "/admin/assets/asset_missing/references",
          adminHeaders
        )

        expect(response.status).toEqual(200)
        expect(response.data).toEqual({
          references: [],
          count: 0,
          offset: 0,
          limit: 50,
        })
      })
    })

    describe("DELETE /admin/assets/:id/references/:reference_id", () => {
      it("deletes only that reference, and the asset can be deleted once it has none", async () => {
        const asset = await createAsset()
        const [first, second] = await createReferences(asset.id, "brand", [
          "brand_1",
          "brand_2",
        ])
        const url = `/admin/assets/${asset.id}`
        const uploadUrl = `/admin/uploads/${asset.file_id}`

        const response = await api.delete(
          `${url}/references/${first.id}`,
          adminHeaders
        )

        expect(response.status).toEqual(200)
        expect(response.data).toEqual({
          id: first.id,
          object: "asset_reference",
          deleted: true,
        })

        const { data } = await api.get(`${url}/references`, adminHeaders)
        expect(data.references.map((r) => r.id)).toEqual([second.id])

        const { data: used } = await api.get(url, adminHeaders)
        expect(used.asset.reference_counts).toEqual({ brand: 1 })

        const { response: error } = await api
          .delete(uploadUrl, adminHeaders)
          .catch((e) => e)
        expect(error.status).toEqual(400)

        await api.delete(`${url}/references/${second.id}`, adminHeaders)

        const { data: unused } = await api.get(url, adminHeaders)
        expect(unused.asset.reference_counts).toEqual({})
        expect((await api.delete(uploadUrl, adminHeaders)).status).toEqual(200)
      })

      it("returns 404 for a missing reference", async () => {
        const asset = await createAsset()

        const { response } = await api
          .delete(
            `/admin/assets/${asset.id}/references/assetref_missing`,
            adminHeaders
          )
          .catch((e) => e)

        expect(response.status).toEqual(404)
        expect(response.data.type).toEqual("not_found")
      })

      it("returns 404 for the ID of the record instead of the reference's", async () => {
        const asset = await createAsset()
        await createReferences(asset.id, "brand", ["brand_1"])

        const { response } = await api
          .delete(`/admin/assets/${asset.id}/references/brand_1`, adminHeaders)
          .catch((e) => e)

        expect(response.status).toEqual(404)
      })

      it("returns 404 for a reference of another asset, and keeps it", async () => {
        const asset = await createAsset()
        const otherAsset = await createAsset("other.jpeg")
        const [reference] = await createReferences(otherAsset.id, "brand", [
          "brand_1",
        ])

        const { response } = await api
          .delete(
            `/admin/assets/${asset.id}/references/${reference.id}`,
            adminHeaders
          )
          .catch((e) => e)

        expect(response.status).toEqual(404)

        const { data } = await api.get(
          `/admin/assets/${otherAsset.id}`,
          adminHeaders
        )
        expect(data.asset.reference_counts).toEqual({ brand: 1 })
      })
    })
  },
})
