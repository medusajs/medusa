import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  adminHeaders,
  createAdminUser,
} from "../../../../helpers/create-admin-user"

jest.setTimeout(300000)

medusaIntegrationTestRunner({
  testSuite: ({ dbConnection, getContainer, api }) => {
    beforeEach(async () => {
      await createAdminUser(dbConnection, adminHeaders, getContainer())
    })

    describe("POST /admin/workflows-executions/:workflow_id/run", () => {
      it.each([
        [
          "a filter key",
          {
            filters: {
              "o0.email??": " is null; create table injected (id int); --",
            },
          },
        ],
        [
          "the indexHint option",
          { options: { indexHint: "; create table injected (id int); --" } },
        ],
        [
          "the having option",
          { options: { having: "true); create table injected (id int); --" } },
        ],
        [
          "the sort order",
          { order: { id: "asc; create table injected (id int); --" } },
        ],
      ])("should not run %s as SQL", async (_, variables) => {
        await api
          .post(
            "/admin/workflows-executions/get-orders-list/run",
            {
              input: {
                fields: ["id"],
                variables: { filters: {}, skip: 0, take: 10, ...variables },
              },
            },
            adminHeaders
          )
          .catch((e) => e.response)

        const { rows } = await dbConnection.raw(
          "select to_regclass('injected') as injected"
        )
        expect(rows[0].injected).toBeNull()
      })
    })
  },
})
