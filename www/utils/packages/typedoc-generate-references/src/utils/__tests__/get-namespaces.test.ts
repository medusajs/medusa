import { mkdirSync, mkdtempSync, rmSync } from "fs"
import { tmpdir } from "os"
import path from "path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { getCoreFlowNamespaces, getNamespaceNames } from "../get-namespaces.js"

const general = vi.hoisted(() => ({ rootPathPrefix: "" }))
vi.mock("../../constants/general.js", () => general)

const CORE_FLOWS = "packages/core/core-flows/src"
const LOYALTY = "packages/plugins/loyalty/src/workflows"

function createDirectories(...directories: string[]) {
  directories.forEach((directory) =>
    mkdirSync(path.join(general.rootPathPrefix, directory), { recursive: true })
  )
}

beforeEach(() => {
  general.rootPathPrefix = mkdtempSync(path.join(tmpdir(), "namespaces-"))
  createDirectories(CORE_FLOWS, LOYALTY)
})

afterEach(() => {
  rmSync(general.rootPathPrefix, { recursive: true, force: true })
})

describe("getCoreFlowNamespaces", () => {
  it("creates a namespace of each directory's workflows and steps", () => {
    createDirectories(
      `${CORE_FLOWS}/price-lists/steps`,
      `${CORE_FLOWS}/price-lists/workflows`,
      `${CORE_FLOWS}/price-lists/utils`,
      `${CORE_FLOWS}/hooks/steps`
    )

    expect(getCoreFlowNamespaces()).toEqual([
      {
        name: "Price List",
        pathPattern: `**/${CORE_FLOWS}/price-lists/**`,
        children: [
          {
            name: "Steps_Price List",
            pathPattern: `**/${CORE_FLOWS}/price-lists/steps/**`,
          },
          {
            name: "Workflows_Price List",
            pathPattern: `**/${CORE_FLOWS}/price-lists/workflows/**`,
          },
        ],
      },
    ])
  })

  it("merges the namespaces of core and loyalty workflows", () => {
    createDirectories(
      `${CORE_FLOWS}/cart/workflows`,
      `${LOYALTY}/carts/steps`,
      `${LOYALTY}/carts/workflows`
    )

    expect(getCoreFlowNamespaces()).toEqual([
      {
        name: "Cart",
        pathPattern: `{**/${CORE_FLOWS}/cart/**,**/${LOYALTY}/carts/**}`,
        children: [
          {
            name: "Workflows_Cart",
            pathPattern: `{**/${CORE_FLOWS}/cart/workflows/**,**/${LOYALTY}/carts/workflows/**}`,
          },
          {
            name: "Steps_Cart",
            pathPattern: `**/${LOYALTY}/carts/steps/**`,
          },
        ],
      },
    ])
  })
})

describe("getNamespaceNames", () => {
  it("separates main and child namespaces", () => {
    expect(
      getNamespaceNames([
        {
          name: "Cart",
          pathPattern: "",
          children: [{ name: "Steps_Cart", pathPattern: "" }],
        },
        { name: "Order", pathPattern: "" },
      ])
    ).toEqual({
      mainNamespaces: ["Cart", "Order"],
      childNamespaces: ["Steps_Cart"],
    })
  })
})
