// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import {
  normalizeHorizontalArrowKey,
  useDocumentDirection,
} from "../use-document-direction"
import { useDataGridKeydownEvent } from "../../components/data-grid/hooks/use-data-grid-keydown-event"

afterEach(() => {
  cleanup()
  document.documentElement.removeAttribute("dir")
})

describe("normalizeHorizontalArrowKey", () => {
  it("returns keys unchanged for ltr or undefined direction", () => {
    expect(normalizeHorizontalArrowKey("ArrowLeft", "ltr")).toBe("ArrowLeft")
    expect(normalizeHorizontalArrowKey("ArrowRight", "ltr")).toBe("ArrowRight")
    expect(normalizeHorizontalArrowKey("ArrowLeft", undefined)).toBe("ArrowLeft")
    expect(normalizeHorizontalArrowKey("ArrowRight", undefined)).toBe(
      "ArrowRight"
    )
    expect(normalizeHorizontalArrowKey("ArrowUp", "ltr")).toBe("ArrowUp")
  })

  it("swaps ArrowLeft and ArrowRight for rtl direction", () => {
    expect(normalizeHorizontalArrowKey("ArrowLeft", "rtl")).toBe("ArrowRight")
    expect(normalizeHorizontalArrowKey("ArrowRight", "rtl")).toBe("ArrowLeft")
  })

  it("leaves vertical and non-arrow keys unchanged for rtl", () => {
    expect(normalizeHorizontalArrowKey("ArrowUp", "rtl")).toBe("ArrowUp")
    expect(normalizeHorizontalArrowKey("ArrowDown", "rtl")).toBe("ArrowDown")
    expect(normalizeHorizontalArrowKey("Enter", "rtl")).toBe("Enter")
  })
})

describe("useDocumentDirection", () => {
  it("reflects document dir changes via MutationObserver", async () => {
    const { result } = renderHook(() => useDocumentDirection())
    expect(result.current).toBeUndefined()

    document.documentElement.setAttribute("dir", "rtl")
    await waitFor(() => expect(result.current).toBe("rtl"))

    document.documentElement.setAttribute("dir", "ltr")
    await waitFor(() => expect(result.current).toBe("ltr"))

    document.documentElement.removeAttribute("dir")
    await waitFor(() => expect(result.current).toBeUndefined())
  })
})

describe("useDataGridKeydownEvent RTL navigation", () => {
  it("swaps ArrowLeft/ArrowRight in rtl while preserving Tab, Shift+Tab, and vertical keys", () => {
    document.documentElement.setAttribute("dir", "rtl")

    const getValidMovement = vi.fn((_row: number, col: number, dir: string) => ({
      row: dir === "ArrowDown" ? 1 : 0,
      col: dir === "ArrowRight" ? col + 1 : dir === "ArrowLeft" ? col - 1 : col,
    }))
    const setSingleRange = vi.fn()
    const scrollToCoordinates = vi.fn()
    const container = document.createElement("div")
    const containerRef = { current: container }

    const matrix = {
      getCellType: () => "text",
      getValidMovement,
    } as any

    const { result } = renderHook(() =>
      useDataGridKeydownEvent({
        containerRef,
        matrix,
        anchor: { row: 0, col: 1 },
        rangeEnd: null,
        isEditing: false,
        scrollToCoordinates,
        setTrapActive: vi.fn(),
        setSingleRange,
        setRangeEnd: vi.fn(),
        onEditingChangeHandler: vi.fn(),
        getValues: vi.fn() as any,
        setValue: vi.fn() as any,
        execute: vi.fn(),
        undo: vi.fn(),
        redo: vi.fn(),
        queryTool: null,
        getSelectionValues: vi.fn(() => []),
        setSelectionValues: vi.fn(),
        restoreSnapshot: vi.fn(),
        createSnapshot: vi.fn(),
      })
    )

    getValidMovement.mockClear()
    setSingleRange.mockClear()
    result.current.handleKeyDownEvent(
      new KeyboardEvent("keydown", { key: "ArrowLeft" })
    )
    expect(getValidMovement).toHaveBeenLastCalledWith(0, 1, "ArrowRight", false)
    expect(setSingleRange).toHaveBeenLastCalledWith({ row: 0, col: 2 })

    getValidMovement.mockClear()
    setSingleRange.mockClear()
    result.current.handleKeyDownEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight" })
    )
    expect(getValidMovement).toHaveBeenLastCalledWith(0, 1, "ArrowLeft", false)
    expect(setSingleRange).toHaveBeenLastCalledWith({ row: 0, col: 0 })

    getValidMovement.mockClear()
    setSingleRange.mockClear()
    result.current.handleKeyDownEvent(
      new KeyboardEvent("keydown", { key: "Tab" })
    )
    expect(getValidMovement).toHaveBeenLastCalledWith(0, 1, "ArrowRight", false)
    expect(setSingleRange).toHaveBeenLastCalledWith({ row: 0, col: 2 })

    getValidMovement.mockClear()
    setSingleRange.mockClear()
    result.current.handleKeyDownEvent(
      new KeyboardEvent("keydown", { key: "Tab", shiftKey: true })
    )
    expect(getValidMovement).toHaveBeenLastCalledWith(0, 1, "ArrowLeft", false)
    expect(setSingleRange).toHaveBeenLastCalledWith({ row: 0, col: 0 })

    getValidMovement.mockClear()
    setSingleRange.mockClear()
    result.current.handleKeyDownEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown" })
    )
    expect(getValidMovement).toHaveBeenLastCalledWith(0, 1, "ArrowDown", false)
    expect(setSingleRange).toHaveBeenLastCalledWith({ row: 1, col: 1 })
  })
})
