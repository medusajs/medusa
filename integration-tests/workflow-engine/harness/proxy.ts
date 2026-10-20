import net from "net"

/**
 * What a proxy does with one node's traffic.
 *
 * - `pass`: forwards it, after `latencyMs` if set.
 * - `cut`: resets open connections and every new one, as a lost route does.
 * - `blackhole`: accepts connections and data but never answers, as a hung
 *   network does. Connections it swallowed data from are reset on `restore`,
 *   since their protocol state is lost, as after a TCP timeout.
 */
export type ProxyMode = "pass" | "cut" | "blackhole"

interface Rule {
  mode: ProxyMode
  latencyMs: number
}

interface Connection {
  identity: string
  client: net.Socket
  upstream?: net.Socket
  swallowed: boolean
}

const PASS: Rule = { mode: "pass", latencyMs: 0 }

/**
 * A TCP proxy that injects network faults per node.
 *
 * Postgres connections are told apart by the `application_name` in their
 * startup message, so every node shares one proxy port: the Redis notifier
 * names its channel after the database host and port, and nodes behind
 * different ports would not hear each other. Proxies with a fixed `identity`
 * (one per node, for Redis) skip that.
 */
export class FaultProxy {
  #server?: net.Server
  #connections = new Set<Connection>()
  #rules = new Map<string, Rule>()
  port = 0

  constructor(
    private readonly options: {
      name: string
      target: { host: string; port: number }
      /**
       * Every connection belongs to this node. Otherwise it is read from the
       * Postgres startup message.
       */
      identity?: string
    }
  ) {}

  async listen(): Promise<number> {
    this.#server = net.createServer((client) => this.#accept(client))
    await new Promise<void>((resolve) =>
      this.#server!.listen(0, "127.0.0.1", resolve)
    )
    this.port = (this.#server!.address() as net.AddressInfo).port
    return this.port
  }

  cut(identity: string) {
    this.#set(identity, { mode: "cut" })
    for (const connection of this.#of(identity)) {
      this.#reset(connection)
    }
  }

  blackhole(identity: string) {
    this.#set(identity, { mode: "blackhole" })
  }

  latency(identity: string, latencyMs: number) {
    this.#set(identity, { latencyMs })
  }

  restore(identity: string) {
    this.#rules.delete(identity)
    for (const connection of this.#of(identity)) {
      if (connection.swallowed) {
        this.#reset(connection)
      }
    }
  }

  /**
   * Resets every open connection of the node once, without changing its
   * rule: the node reconnects at once.
   */
  resetConnections(identity: string) {
    for (const connection of this.#of(identity)) {
      this.#reset(connection)
    }
  }

  openConnections(identity: string) {
    return this.#of(identity).length
  }

  async close() {
    for (const connection of this.#connections) {
      this.#reset(connection)
    }
    await new Promise<void>((resolve) =>
      this.#server ? this.#server.close(() => resolve()) : resolve()
    )
  }

  #set(identity: string, rule: Partial<Rule>) {
    this.#rules.set(identity, { ...this.#rule(identity), ...rule })
  }

  #rule(identity: string): Rule {
    return this.#rules.get(identity) ?? PASS
  }

  #of(identity: string) {
    return [...this.#connections].filter((c) => c.identity === identity)
  }

  #reset(connection: Connection) {
    this.#connections.delete(connection)
    connection.client.resetAndDestroy()
    connection.upstream?.resetAndDestroy()
  }

  #accept(client: net.Socket) {
    client.on("error", () => undefined)
    if (this.options.identity) {
      this.#open(client, this.options.identity, Buffer.alloc(0))
      return
    }

    // Postgres: hold the bytes until the startup message is complete.
    let buffered = Buffer.alloc(0)
    const onData = (chunk: Buffer) => {
      buffered = Buffer.concat([buffered, chunk])
      const identity = startupIdentity(buffered)
      if (identity === undefined) {
        return
      }
      client.off("data", onData)
      this.#open(client, identity, buffered)
    }
    client.on("data", onData)
  }

  #open(client: net.Socket, identity: string, first: Buffer) {
    const connection: Connection = { identity, client, swallowed: false }
    this.#connections.add(connection)
    client.on("close", () => {
      this.#connections.delete(connection)
      connection.upstream?.destroy()
    })

    const rule = this.#rule(identity)
    if (rule.mode === "cut") {
      this.#reset(connection)
      return
    }

    const upstream = net.connect(this.options.target.port, this.options.target.host)
    connection.upstream = upstream
    upstream.on("error", () => client.destroy())
    upstream.on("close", () => client.destroy())

    const forward = (to: net.Socket, chunk: Buffer) => {
      const current = this.#rule(identity)
      if (current.mode === "blackhole") {
        connection.swallowed = true
        return
      }
      if (current.mode === "cut") {
        return
      }
      if (current.latencyMs > 0) {
        setTimeout(() => !to.destroyed && to.write(chunk), current.latencyMs)
      } else {
        to.write(chunk)
      }
    }

    if (first.length) {
      forward(upstream, first)
    }
    client.on("data", (chunk) => forward(upstream, chunk))
    upstream.on("data", (chunk) => forward(client, chunk))
  }
}

/**
 * The `application_name` of a Postgres startup message, `""` for a complete
 * message without one, or undefined while it is incomplete.
 */
function startupIdentity(buffer: Buffer): string | undefined {
  if (buffer.length < 8) {
    return undefined
  }
  const length = buffer.readInt32BE(0)
  if (buffer.length < length) {
    return undefined
  }
  const fields = buffer.subarray(8, length).toString("utf8").split("\0")
  for (let i = 0; i + 1 < fields.length; i += 2) {
    if (fields[i] === "application_name") {
      return fields[i + 1]
    }
  }
  return ""
}
