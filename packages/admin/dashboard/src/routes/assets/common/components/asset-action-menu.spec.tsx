// @vitest-environment jsdom
import { HttpTypes } from "@medusajs/types"
import { TooltipProvider } from "@medusajs/ui"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { ActionGroup } from "../../../../components/common/action-menu"
import { AssetActionMenu } from "./asset-action-menu"
import { AssetProviderBadge } from "./asset-provider-badge"

const mocks = vi.hoisted(() => ({ canWrite: true }))

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock("../../../../components/common/action-menu", () => ({
  ActionMenu: ({ groups }: { groups: ActionGroup[] }) => (
    <>
      {groups
        .flatMap(({ actions }) => actions)
        .map(({ label, disabled }) => (
          <button key={label} disabled={disabled}>
            {label}
          </button>
        ))}
    </>
  ),
}))

vi.mock("../../../../hooks/use-resource-permissions", () => ({
  useResourcePermissions: () => ({
    canUpdate: mocks.canWrite,
    canDelete: mocks.canWrite,
  }),
}))

vi.mock("../hooks/use-delete-asset-action", () => ({
  useDeleteAssetAction: () => vi.fn(),
}))

const renderAsset = (activeProviderId: string) => {
  const asset = {
    id: "asset_1",
    provider_id: "local",
  } as HttpTypes.AdminAsset

  render(
    <TooltipProvider>
      <AssetProviderBadge asset={asset} activeProviderId={activeProviderId} />
      <AssetActionMenu
        asset={asset}
        activeProviderId={activeProviderId}
        editTo="edit"
      />
    </TooltipProvider>
  )
}

const getButton = (name: string) =>
  screen.getByRole<HTMLButtonElement>("button", { name })

describe("AssetActionMenu", () => {
  afterEach(() => {
    cleanup()
    mocks.canWrite = true
  })

  it("allows deleting an asset of the configured provider", () => {
    renderAsset("local")

    expect(screen.queryByText("assets.otherProvider.badge")).toBeNull()
    expect(getButton("actions.delete").disabled).toBe(false)
  })

  it("flags an asset of another provider and disables editing and deleting it", () => {
    renderAsset("s3")

    expect(screen.getByText("assets.otherProvider.badge")).toBeTruthy()
    expect(getButton("actions.delete").disabled).toBe(true)
    expect(getButton("actions.edit").disabled).toBe(true)
  })

  it("only allows copying the URL without write permissions", () => {
    mocks.canWrite = false

    renderAsset("local")

    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([
      "assets.copyUrl.action",
    ])
  })
})
