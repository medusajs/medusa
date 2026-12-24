import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  adminHeaders,
  createAdminUser,
} from "../../../../helpers/create-admin-user"

jest.setTimeout(60000)

medusaIntegrationTestRunner({
  testSuite: ({ dbConnection, api, getContainer }) => {
    beforeEach(async () => {
      await createAdminUser(dbConnection, adminHeaders, getContainer())
    })

    describe("with an event bus that doesn't store events", () => {
      it("has no summary, and still lists the subscribers", async () => {
        const summary = await api.get("/admin/events/summary", adminHeaders)
        expect(summary.data).toEqual({ summary: null })

        const { data } = await api.get(
          "/admin/events/subscribers",
          adminHeaders
        )
        expect(data.subscribers).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              id: "payment-webhook-handler",
              failed_count: 0,
            }),
          ])
        )
      })

      it("responds with 404 for stored events", async () => {
        const failed = await api
          .get("/admin/events/failed", adminHeaders)
          .catch((e) => e.response)
        expect(failed.status).toBe(404)
        expect(failed.data.message).toContain("doesn't store events")

        const retry = await api
          .post("/admin/events/failed/retry", { all: true }, adminHeaders)
          .catch((e) => e.response)
        expect(retry.status).toBe(404)
      })
    })
  },
})
