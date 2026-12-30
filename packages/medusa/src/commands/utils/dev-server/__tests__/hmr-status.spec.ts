import { HmrStatusTracker } from "../hmr-status"

describe("HmrStatusTracker", () => {
  it("should start ready at generation 0 with no error or warnings", () => {
    const tracker = new HmrStatusTracker()

    expect(tracker.getSnapshot()).toEqual({
      status: "ready",
      generation: 0,
      lastReloadMs: null,
      lastReloadAt: null,
      lastError: null,
      warnings: [],
    })
  })

  it("should track reloading, success, and generation increments", () => {
    const tracker = new HmrStatusTracker()

    tracker.beginReload()
    expect(tracker.getSnapshot().status).toBe("reloading")

    tracker.addWarning(
      "src/lib/unused.ts is not imported by any loaded module — skipped"
    )
    tracker.finishSuccess()

    const snap = tracker.getSnapshot()
    expect(snap.status).toBe("ready")
    expect(snap.generation).toBe(1)
    expect(typeof snap.lastReloadMs).toBe("number")
    expect(snap.lastReloadAt).not.toBeNull()
    expect(snap.lastError).toBeNull()
    expect(snap.warnings).toEqual([
      "src/lib/unused.ts is not imported by any loaded module — skipped",
    ])
  })

  it("should record errors and clear them on the next successful reload", () => {
    const tracker = new HmrStatusTracker()

    tracker.beginReload()
    tracker.finishError(
      new Error("SyntaxError: unexpected token"),
      "src/api/a/route.ts"
    )

    expect(tracker.getSnapshot()).toMatchObject({
      status: "error",
      generation: 1,
      lastError: {
        message: "SyntaxError: unexpected token",
        file: "src/api/a/route.ts",
      },
    })

    tracker.beginReload()
    tracker.finishSuccess()

    expect(tracker.getSnapshot()).toMatchObject({
      status: "ready",
      generation: 2,
      lastError: null,
      warnings: [],
    })
  })

  it("should cap and deduplicate warnings to keep snapshots bounded", () => {
    const tracker = new HmrStatusTracker()
    tracker.beginReload()

    for (let i = 0; i < 10; i++) {
      tracker.addWarning(`warning-${i}`)
      tracker.addWarning(`warning-${i}`)
    }

    expect(tracker.getSnapshot().warnings).toHaveLength(5)
    expect(tracker.getSnapshot().warnings).toEqual([
      "warning-0",
      "warning-1",
      "warning-2",
      "warning-3",
      "warning-4",
    ])
  })
})
