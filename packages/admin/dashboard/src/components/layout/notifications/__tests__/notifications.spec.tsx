// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { Notifications } from "../notifications"

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}))

vi.mock("../../../../hooks/api", () => ({
  notificationQueryKeys: { all: ["notifications"] },
  useMe: () => ({ user: undefined }),
  useNotifications: () => ({ notifications: [] }),
}))

vi.mock("../../../../hooks/use-resource-permissions", () => ({
  useNotificationPermissions: () => ({ canRead: true }),
}))

vi.mock("../../../../lib/client", () => ({
  sdk: { admin: { notification: { list: vi.fn() } } },
}))

vi.mock("../../../common/infinite-list", () => ({
  InfiniteList: () => null,
}))

vi.mock("../../../common/file-preview", () => ({
  FilePreview: () => null,
}))

describe("Notifications", () => {
  afterEach(() => {
    cleanup()
  })

  it("should give the notifications trigger an accessible name", () => {
    render(<Notifications />)

    expect(
      screen.getByRole("button", { name: "notifications.domain" })
    ).toBeTruthy()
  })
})
