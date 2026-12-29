import {
  IAuditModuleService,
  IEventBusModuleService,
  IRbacModuleService,
} from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { setTimeout as sleep } from "node:timers/promises"
import {
  adminHeaders,
  createAdminUser,
} from "../../../../helpers/create-admin-user"

jest.setTimeout(60000)

process.env.ENABLE_POSTGRES_EVENT_BUS = "true"
process.env.ENABLE_AUDIT_MODULE = "true"
process.env.ENABLE_RBAC_MODULE = "true"

const EVENT = "test-event.failed"

medusaIntegrationTestRunner({
  testSuite: ({ dbConnection, api, getContainer, dbUtils }) => {
    let eventBus: IEventBusModuleService
    let adminId: string
    const readerHeaders = { headers: { ...adminHeaders.headers } }
    const noRolesHeaders = { headers: { ...adminHeaders.headers } }
    let down = true
    const sent = jest.fn()
    const sendEmail = async (event: unknown) => {
      if (down) {
        throw new Error("Too many requests")
      }
      sent(event)
    }

    const waitFor = async (condition: () => Promise<boolean>) => {
      const deadline = Date.now() + 10_000
      while (!(await condition())) {
        if (Date.now() > deadline) {
          throw new Error("Timed out waiting for the condition")
        }
        await sleep(50)
      }
    }
    const listFailed = async (params = {}) =>
      (await api.get("/admin/events/failed", { ...adminHeaders, params })).data
    const failEvent = async (data: Record<string, unknown> = {}) => {
      const { count } = await listFailed()
      await eventBus.emit({ name: EVENT, data })
      await waitFor(async () => (await listFailed()).count === count + 1)
      return (await listFailed()).events[0]
    }
    const status = (request: Promise<unknown>) =>
      request.then(
        (response: any) => response.status,
        (error) => error.response.status
      )

    beforeAll(async () => {
      const container = getContainer()
      eventBus = container.resolve(Modules.EVENT_BUS)
      eventBus.subscribe(EVENT, sendEmail, {
        subscriberId: "send-email",
        source: "src/subscribers/send-email.ts",
      })
      eventBus.subscribe(EVENT, async () => undefined, {
        subscriberId: "reserve-points",
      })

      const { user } = await createAdminUser(
        dbConnection,
        adminHeaders,
        container
      )
      adminId = user.id

      const rbac = container.resolve<IRbacModuleService>(Modules.RBAC)
      const [policy] = await rbac.listRbacPolicies({ key: "event:read" })
      const [role] = await rbac.createRbacRoles([{ name: "Event reader" }])
      await rbac.createRbacRolePolicies([
        { role_id: role.id, policy_id: policy.id },
      ])
      await createAdminUser(dbConnection, readerHeaders, container, {
        email: "reader@medusa.js",
        roles: [role.id],
      })
      await createAdminUser(dbConnection, noRolesHeaders, container, {
        email: "no-roles@medusa.js",
        roles: [],
      })

      await dbUtils.snapshot()
    })

    beforeEach(() => {
      down = true
      sent.mockClear()
    })

    describe("failed events", () => {
      it("shows a failed event with its subscribers, and hides its payload until it's revealed", async () => {
        const { id } = await failEvent({
          entity_id: "jane@medusa.js",
          token: "secret-token",
        })

        const list = await listFailed({ subscriber_id: "send-email" })
        expect(list).toEqual({
          events: [
            expect.objectContaining({
              id,
              name: EVENT,
              can_retry: true,
              missing_subscriber_ids: [],
            }),
          ],
          count: 1,
          offset: 0,
          limit: 20,
        })
        expect(list.events[0]).not.toHaveProperty("data")

        const detail = await api.get(`/admin/events/failed/${id}`, adminHeaders)
        expect(detail.data.event).toEqual(
          expect.objectContaining({
            id,
            data: { entity_id: "[hidden]", token: "[hidden]" },
            subscribers: [
              {
                id: "send-email",
                registered: true,
                source: "src/subscribers/send-email.ts",
                status: "failed",
                error: {
                  message: "Too many requests",
                  stack: expect.stringContaining("Too many requests"),
                },
              },
              {
                id: "reserve-points",
                registered: true,
                source: null,
                status: "succeeded",
                error: null,
              },
            ],
          })
        )
        expect(JSON.stringify(detail.data)).not.toContain("secret-token")
        expect(detail.data.event).not.toHaveProperty("metadata")

        const payload = await api.get(
          `/admin/events/failed/${id}/payload`,
          adminHeaders
        )
        expect(payload.data.payload.data).toEqual({
          entity_id: "jane@medusa.js",
          token: "secret-token",
        })

        const audit = getContainer().resolve<IAuditModuleService>(Modules.AUDIT)
        await audit.flush()
        const { data } = await api.get("/admin/audit-logs", adminHeaders)
        expect(data.audit_logs).toEqual([
          expect.objectContaining({
            action: "event.reveal_payload",
            actor_id: adminId,
            resource_type: "event",
            resource_id: id,
          }),
        ])
        expect(JSON.stringify(data)).not.toContain("secret-token")
      })

      it("retries failed events, running only the subscriber that failed", async () => {
        const first = await failEvent({ n: 1 })
        await failEvent({ n: 2 })
        down = false

        const preview = await api.post(
          "/admin/events/failed/retry/preview",
          { all: true },
          adminHeaders
        )
        expect(preview.data).toEqual({
          count: 2,
          retryable_count: 2,
          missing_subscriber_ids: [],
          dropped_subscriber_ids: [],
          unverified_count: 0,
        })
        expect((await listFailed()).count).toBe(2)

        const one = await api.post(
          "/admin/events/failed/retry",
          { filters: { id: [first.id] } },
          adminHeaders
        )
        expect(one.data).toEqual({
          retried_count: 1,
          skipped_count: 0,
          error: null,
        })
        await waitFor(async () => sent.mock.calls.length === 1)
        expect(sent).toHaveBeenCalledWith(
          expect.objectContaining({ data: { n: 1 } })
        )

        await api.post(
          "/admin/events/failed/retry",
          { all: true },
          adminHeaders
        )
        await waitFor(async () => sent.mock.calls.length === 2)
        expect((await listFailed()).count).toBe(0)
      })

      it("rejects a retry that selects nothing", async () => {
        await failEvent()

        expect(
          await status(api.post("/admin/events/failed/retry", {}, adminHeaders))
        ).toBe(400)
        expect(
          await status(
            api.post(
              "/admin/events/failed/retry",
              { filters: {} },
              adminHeaders
            )
          )
        ).toBe(400)
        expect((await listFailed()).count).toBe(1)
      })

      it("discards failed events", async () => {
        const { id } = await failEvent()

        const { data } = await api.post(
          "/admin/events/failed/discard",
          { ids: [id, "evbus_unknown"] },
          adminHeaders
        )

        expect(data).toEqual({ ids: [id], object: "event", deleted: true })
        expect(
          await status(api.get(`/admin/events/failed/${id}`, adminHeaders))
        ).toBe(404)
      })
    })

    describe("delivered events", () => {
      const listDelivered = async (params = {}, headers = adminHeaders) =>
        (await api.get("/admin/events/delivered", { ...headers, params })).data
      const deliverEvent = async (data: Record<string, unknown>) => {
        down = false
        await eventBus.emit({ name: EVENT, data })
        await waitFor(
          async () => (await listDelivered({ name: EVENT })).count === 1
        )
        return (await listDelivered({ name: EVENT })).events[0]
      }

      it("shows a delivered event with its subscribers, and hides its payload until it's revealed", async () => {
        const { id, ...listed } = await deliverEvent({ token: "secret-token" })
        expect(listed).toEqual(
          expect.objectContaining({
            name: EVENT,
            failed_attempts: 0,
            completed_subscriber_ids: ["send-email", "reserve-points"],
            delivered_at: expect.any(String),
          })
        )
        expect(listed).not.toHaveProperty("data")
        expect((await listDelivered({ subscriber_id: "unknown" })).count).toBe(
          0
        )

        const { event } = (
          await api.get(`/admin/events/delivered/${id}`, adminHeaders)
        ).data
        expect(event).not.toHaveProperty("metadata")
        expect(event.data).toEqual({ token: "[hidden]" })
        expect(event.subscribers).toEqual([
          {
            id: "send-email",
            registered: true,
            source: "src/subscribers/send-email.ts",
            status: "succeeded",
            error: null,
          },
          expect.objectContaining({ id: "reserve-points", error: null }),
        ])

        const { payload } = (
          await api.get(`/admin/events/delivered/${id}/payload`, adminHeaders)
        ).data
        expect(payload.data).toEqual({ token: "secret-token" })

        const audit = getContainer().resolve<IAuditModuleService>(Modules.AUDIT)
        await audit.flush()
        const { audit_logs } = (
          await api.get("/admin/audit-logs", adminHeaders)
        ).data
        expect(
          audit_logs.filter(({ resource_id }) => resource_id === id)
        ).toEqual([expect.objectContaining({ action: "event.reveal_payload" })])

        const { summary } = (
          await api.get("/admin/events/summary", adminHeaders)
        ).data
        expect(summary.delivered_retention_minutes).toBe(60)
      })

      it("needs the policies to read them and their payload", async () => {
        const { id } = await deliverEvent({})
        const path = `/admin/events/delivered`

        for (const url of [path, `${path}/${id}`]) {
          expect(await status(api.get(url, readerHeaders))).toBe(200)
          expect(await status(api.get(url, noRolesHeaders))).toBe(403)
        }
        expect(
          await status(api.get(`${path}/${id}/payload`, readerHeaders))
        ).toBe(403)
      })

      it.each([
        {
          name: "auth.password_reset",
          secret: "token",
          request: () =>
            api.post("/auth/user/emailpass/reset-password", {
              identifier: "admin@medusa.js",
            }),
        },
        {
          name: "auth.verification_requested",
          secret: "code",
          request: () =>
            api.post(
              "/auth/verification/request",
              {
                entity_id: "admin@medusa.js",
                entity_type: "email",
                code_provider: "token",
              },
              adminHeaders
            ),
        },
      ])(
        "doesn't keep a delivered $name, which holds a $secret",
        async ({ name, secret, request }) => {
          const received = jest.fn()
          eventBus.subscribe(name, async ({ data }) => received(data), {
            subscriberId: `send-${secret}`,
          })

          await request()
          await waitFor(async () => received.mock.calls.length === 1)
          // It is in the queue until its delivery is recorded.
          await waitFor(async () => {
            const { data } = await api.get("/admin/events/queue", adminHeaders)
            return data.count === 0
          })

          expect(received).toHaveBeenCalledWith(
            expect.objectContaining({ [secret]: expect.any(String) })
          )
          expect((await listDelivered()).count).toBe(0)
        }
      )

      it("doesn't find a failed event", async () => {
        const { id } = await failEvent()
        expect(
          await status(api.get(`/admin/events/delivered/${id}`, adminHeaders))
        ).toBe(404)
      })
    })

    it("lists queued events and summarizes them", async () => {
      await failEvent()
      await eventBus.emit(
        { name: EVENT, data: {} },
        { delay: 3_600_000, attempts: 3 }
      )

      const { data } = await api.get("/admin/events/queue", {
        ...adminHeaders,
        params: { name: EVENT, state: ["scheduled"] },
      })
      expect(data).toEqual({
        events: [
          expect.objectContaining({
            name: EVENT,
            state: "scheduled",
            attempts: 0,
            max_attempts: 3,
            due_at: expect.any(String),
          }),
        ],
        count: 1,
        offset: 0,
        limit: 20,
      })
      expect(data.events[0]).not.toHaveProperty("data")

      const { summary } = (await api.get("/admin/events/summary", adminHeaders))
        .data
      expect(summary.failed).toBe(1)
      expect(summary.states.scheduled).toBe(1)
    })

    it("lists subscribers with their source and failures", async () => {
      await failEvent()

      const { subscribers } = (
        await api.get("/admin/events/subscribers", adminHeaders)
      ).data

      expect(subscribers).toEqual(
        expect.arrayContaining([
          {
            id: "send-email",
            events: [EVENT],
            source: "src/subscribers/send-email.ts",
            in_process: false,
            registered: true,
            failed_count: 1,
          },
          expect.objectContaining({
            id: "payment-webhook-handler",
            events: ["payment.webhook_received"],
            source: "@medusajs/medusa",
          }),
        ])
      )
    })

    it("needs a policy for each action", async () => {
      const { id } = await failEvent()
      const reads = [
        "summary",
        "subscribers",
        "queue",
        "failed",
        `failed/${id}`,
      ].map((path) => `/admin/events/${path}`)

      for (const path of reads) {
        expect([path, await status(api.get(path, readerHeaders))]).toEqual([
          path,
          200,
        ])
        expect([path, await status(api.get(path, noRolesHeaders))]).toEqual([
          path,
          403,
        ])
      }
      // The payload's policy also covers stack traces, but not messages.
      for (const [headers, stack] of [
        [readerHeaders, null],
        [adminHeaders, expect.stringContaining("Too many requests")],
      ] as const) {
        const listed = (await api.get("/admin/events/failed", headers)).data
          .events[0]
        const { event } = (await api.get(`/admin/events/failed/${id}`, headers))
          .data
        const error = { message: "Too many requests", stack }
        expect(listed.errors).toEqual([
          { subscriber_id: "send-email", ...error },
        ])
        expect(event.errors).toEqual(listed.errors)
        expect(event.subscribers[0].error).toEqual(error)
      }

      const selection = { filters: { id: [id] } }
      expect(
        await status(
          api.post(
            "/admin/events/failed/retry/preview",
            selection,
            readerHeaders
          )
        )
      ).toBe(200)

      const forbidden = [
        api.get(`/admin/events/failed/${id}/payload`, readerHeaders),
        api.post("/admin/events/failed/retry", selection, readerHeaders),
        api.post("/admin/events/failed/discard", { ids: [id] }, readerHeaders),
        api.post(
          "/admin/events/failed/retry/preview",
          selection,
          noRolesHeaders
        ),
      ]
      expect(await Promise.all(forbidden.map(status))).toEqual([
        403, 403, 403, 403,
      ])
      expect((await listFailed()).count).toBe(1)
    })
  },
})
