import React from "react"
import { describe, expect, test, vi } from "vitest"
import { render } from "@testing-library/react"

// mock components
vi.mock("docs-ui", () => ({
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
  PermissionsBadge: ({
    permissions,
    label,
    tooltip,
    className,
  }: {
    permissions: string[]
    label: string
    tooltip: React.ReactNode
    className?: string
  }) => (
    <div data-testid="badge" className={className}>
      <span data-testid="permissions">{permissions.join(", ")}</span>
      <span data-testid="label">{label}</span>
      <span data-testid="tooltip">{tooltip}</span>
    </div>
  ),
}))

import { CloudRole, RolesBadge } from ".."

describe("rendering", () => {
  test("renders only the admin role by default", () => {
    const { getByTestId } = render(<RolesBadge />)
    expect(getByTestId("permissions").textContent).toBe("Admin")
    expect(getByTestId("label")).toHaveTextContent("Requires role:")
    expect(getByTestId("tooltip")).toHaveTextContent(
      "must have this role to perform"
    )
  })

  test("renders multiple roles", () => {
    const { getByTestId } = render(<RolesBadge roles={["developer"]} />)
    expect(getByTestId("permissions").textContent).toBe("Admin, Developer")
    expect(getByTestId("label")).toHaveTextContent("Requires one of the roles:")
    expect(getByTestId("tooltip")).toHaveTextContent(
      "must have one of these roles to perform"
    )
  })

  test("renders roles in a fixed order", () => {
    const { getByTestId } = render(
      <RolesBadge roles={["billing", "developer"]} />
    )
    expect(getByTestId("permissions").textContent).toBe(
      "Admin, Developer, Billing"
    )
  })

  test("ignores unknown roles", () => {
    const { getByTestId } = render(
      <RolesBadge roles={["unknown" as CloudRole]} />
    )
    expect(getByTestId("permissions").textContent).toBe("Admin")
  })

  test("links to the roles documentation and passes the class name", () => {
    const { getByRole, getByTestId } = render(<RolesBadge className="my-1" />)
    expect(getByRole("link")).toHaveAttribute(
      "href",
      "https://docs.medusajs.com/cloud/organizations/roles"
    )
    expect(getByTestId("badge")).toHaveClass("my-1")
  })
})
