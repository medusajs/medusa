import {
  context,
  Context,
  ContextManager,
  ROOT_CONTEXT,
  SpanStatusCode,
  trace,
} from "@medusajs/framework/opentelemetry/api"
import {
  InMemorySpanExporter,
  SimpleSpanProcessor,
  TracerProvider,
} from "@medusajs/framework/opentelemetry/sdk-trace"
import { AsyncLocalStorage } from "async_hooks"
import { ModulesSdkUtils } from "@medusajs/framework/utils"
import { instrumentDatabase } from "../index"

jest.mock("../../commands/start", () => {
  return {}
})

const exporter = new InMemorySpanExporter()

// What the SDK's context manager does: the active context follows async calls
class TestContextManager implements ContextManager {
  #storage = new AsyncLocalStorage<Context>()
  active() {
    return this.#storage.getStore() ?? ROOT_CONTEXT
  }
  with<A extends unknown[], F extends (...args: A) => ReturnType<F>>(
    ctx: Context,
    fn: F,
    thisArg?: ThisParameterType<F>,
    ...args: A
  ) {
    return this.#storage.run(ctx, () => fn.call(thisArg, ...args))
  }
  bind<T>(_: Context, target: T) {
    return target
  }
  enable() {
    return this
  }
  disable() {
    this.#storage.disable()
    return this
  }
}

describe("instrumentDatabase", () => {
  let connection: ReturnType<typeof ModulesSdkUtils.createPgConnection>
  const parent = () => trace.getTracer("test").startSpan("request")
  const inSpan = <T>(fn: () => T) => {
    const span = parent()
    const result = context.with(trace.setSpan(context.active(), span), fn)
    span.end()
    return result
  }

  beforeAll(() => {
    context.setGlobalContextManager(new TestContextManager())
    trace.setGlobalTracerProvider(
      new TracerProvider({
        spanProcessors: [new SimpleSpanProcessor({ exporter })],
      })
    )
    instrumentDatabase()
    // knex doesn't connect until a query runs: the events are emitted by hand
    connection = ModulesSdkUtils.createPgConnection({
      clientUrl: "postgres://localhost:5432/unused",
      schema: "public",
    })
  })

  afterEach(() => exporter.reset())

  afterAll(async () => {
    ModulesSdkUtils.setPgConnectionTracer(undefined)
    await connection.destroy()
    context.disable()
  })

  const dbSpans = () =>
    exporter.getFinishedSpans().filter((span) => span.name !== "request")

  it("records a span per query, in the active span, without the values", () => {
    inSpan(() => {
      connection.emit("query", {
        __knexQueryUid: "1",
        sql: 'select * from "product" where "id" = ?',
        bindings: ["prod_secret"],
      })
      connection.emit("query-response", [], { __knexQueryUid: "1" })
    })

    const [span] = dbSpans()
    const request = exporter
      .getFinishedSpans()
      .find((span) => span.name === "request")!
    expect(span.name).toBe("pg.query:SELECT")
    expect(span.attributes).toEqual({
      "db.system": "postgresql",
      "db.statement": 'select * from "product" where "id" = ?',
      "db.operation": "SELECT",
    })
    expect(span.parentSpanContext?.spanId ?? (span as any).parentSpanId).toBe(
      request.spanContext().spanId
    )
    expect(span.status.code).toBe(SpanStatusCode.UNSET)
  })

  it("reports a failed query as an error", () => {
    inSpan(() => {
      connection.emit("query", { __knexQueryUid: "2", sql: "select 1" })
      connection.emit("query-error", new Error("relation does not exist"), {
        __knexQueryUid: "2",
      })
    })

    const [span] = dbSpans()
    expect(span.status).toEqual({
      code: SpanStatusCode.ERROR,
      message: "relation does not exist",
    })
    expect(span.events[0].name).toBe("exception")
  })

  it("records nothing outside a span, and leaves out transaction statements", () => {
    connection.emit("query", { __knexQueryUid: "3", sql: "select 1" })
    connection.emit("query-response", [], { __knexQueryUid: "3" })
    inSpan(() => {
      connection.emit("query", { sql: "BEGIN;" })
      connection.emit("query", { sql: "COMMIT;" })
    })

    expect(dbSpans()).toEqual([])
  })

  it("leaves the values written into a statement out of it", () => {
    const statement = (sql: string) => {
      inSpan(() => {
        connection.emit("query", { __knexQueryUid: "4", sql })
        connection.emit("query-response", [], { __knexQueryUid: "4" })
      })
      const [span] = dbSpans()
      exporter.reset()
      return span.attributes["db.statement"]
    }

    expect(
      statement(
        `insert into "customer" ("id", "email", "note", "total", "s0") values ('cus_1', 'jane@example.com', 'it''s fine', 42.5, -3) returning "id"`
      )
    ).toBe(
      `insert into "customer" ("id", "email", "note", "total", "s0") values (?, ?, ?, ?, ?) returning "id"`
    )
    expect(
      statement(
        `select "p0".* from "product" as "p0" where "p0"."id" = $1 limit 10`
      )
    ).toBe(`select "p0".* from "product" as "p0" where "p0"."id" = $1 limit ?`)
  })
})
