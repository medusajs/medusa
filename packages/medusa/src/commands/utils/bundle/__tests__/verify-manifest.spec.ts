import { compareDiscoveries } from "../verify-manifest"

const compare = (
  reading: Parameters<typeof compareDiscoveries>[0]["reading"],
  loading: Parameters<typeof compareDiscoveries>[0]["loading"],
  explained: Record<string, string> = {}
) => compareDiscoveries({ reading, loading, explained })

describe("compareDiscoveries", () => {
  it("finds nothing when both agree", () => {
    const found = {
      routes: { "/r.js": { methods: ["GET"], cors: false } },
      subscribers: { "/s.js": { config: { event: "a" }, handlerName: "h" } },
      workflows: { w: "/w.js" },
      workflowHooks: { w: ["/h.js"] },
      lazyWorkflowFiles: ["/w.js"],
    }

    expect(compare(found, found)).toEqual({
      different: [],
      onlyByLoading: [],
      onlyByReading: [],
      expected: 0,
    })
  })

  it("compares route methods regardless of their order", () => {
    const result = compare(
      { routes: { "/r.js": { methods: ["POST", "GET"] } } },
      { routes: { "/r.js": { methods: ["GET", "POST"] } } }
    )

    expect(result.different).toEqual([])
  })

  it("reports values that differ", () => {
    const result = compare(
      {
        routes: { "/r.js": { methods: ["GET"] } },
        subscribers: { "/s.js": { config: { event: "a" }, handlerName: "h" } },
        workflows: { w: "/a.js" },
      },
      {
        routes: { "/r.js": { methods: ["GET", "POST"] } },
        subscribers: { "/s.js": { config: { event: "b" }, handlerName: "h" } },
        workflows: { w: "/b.js" },
      }
    )

    expect(result.different).toHaveLength(3)
    expect(result.different[0]).toContain("routes: /r.js")
    expect(result.different[2]).toContain("workflows: w")
  })

  it("compares hook files sorted, and workflow files as sets", () => {
    const result = compare(
      {
        workflowHooks: { w: ["/b.js", "/a.js"] },
        lazyWorkflowFiles: ["/b", "/a"],
      },
      {
        workflowHooks: { w: ["/a.js", "/b.js"] },
        lazyWorkflowFiles: ["/a", "/b"],
      }
    )

    expect(result).toEqual({
      different: [],
      onlyByLoading: [],
      onlyByReading: [],
      expected: 0,
    })
  })

  it("reports what only one side found", () => {
    const result = compare(
      {
        routes: { "/read.js": { methods: ["GET"] } },
        workflows: { r: "/r.js" },
      },
      {
        routes: { "/loaded.js": { methods: ["GET"] } },
        lazyWorkflowFiles: ["/l.js"],
      }
    )

    expect(result.onlyByLoading).toEqual([
      "routes: /loaded.js",
      "lazyWorkflowFiles: /l.js",
    ])
    expect(result.onlyByReading).toEqual([
      "routes: /read.js",
      "workflows: r (/r.js)",
    ])
  })

  it("counts what only loading found in files that load at boot as expected", () => {
    const result = compare(
      {},
      {
        routes: { "/unreadable.js": { methods: ["GET"] } },
        subscribers: { "/unreadable-sub.js": { config: {}, handlerName: "h" } },
        workflows: { w: "/unreadable-wf.js" },
        workflowHooks: { w: ["/unreadable-hooks.js"] },
        lazyWorkflowFiles: ["/unreadable-wf.js"],
      },
      {
        "/unreadable.js": "route: x",
        "/unreadable-sub.js": "subscriber: x",
        "/unreadable-wf.js": "workflow: x",
        "/unreadable-hooks.js": "hook: x",
      }
    )

    expect(result.onlyByLoading).toEqual([])
    expect(result.expected).toBe(5)
  })

  it("still reports what an unreadable file doesn't explain", () => {
    const result = compare(
      {},
      { routes: { "/other.js": { methods: ["GET"] } } },
      { "/unreadable.js": "route: x" }
    )

    expect(result.onlyByLoading).toEqual(["routes: /other.js"])
  })
})
