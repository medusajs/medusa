// @vitest-environment jsdom
import { FetchError } from "@medusajs/js-sdk"
import { QueryClientProvider, useQuery } from "@tanstack/react-query"
import { act, cleanup, render, screen } from "@testing-library/react"
import { RouterProvider, createMemoryRouter } from "react-router-dom"
import { afterEach, describe, expect, it } from "vitest"

import { queryClient } from "../../../../lib/query-client"
import { ErrorBoundary } from "../error-boundary"

let isSessionValid = true

const fetchOrders = async () => {
  if (!isSessionValid) {
    throw new FetchError("Unauthorized", "Unauthorized", 401)
  }

  return { count: 1 }
}

const OrderList = () => {
  const { data, isError, error } = useQuery({
    queryKey: ["orders"],
    queryFn: fetchOrders,
  })

  if (isError) {
    throw error
  }

  return <div>{data ? "Orders loaded" : "Loading orders"}</div>
}

const createRouter = () =>
  createMemoryRouter(
    [
      { path: "/login", element: <div>Login page</div> },
      {
        path: "/orders",
        element: <OrderList />,
        errorElement: <ErrorBoundary />,
      },
    ],
    { initialEntries: ["/orders"] }
  )

describe("ErrorBoundary", () => {
  afterEach(() => {
    cleanup()
    queryClient.clear()
    isSessionValid = true
  })

  it("should show the requested page after signing in again once the session expired", async () => {
    const router = createRouter()

    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    )

    expect(await screen.findByText("Orders loaded")).toBeTruthy()

    isSessionValid = false

    await act(async () => {
      await queryClient.refetchQueries({ queryKey: ["orders"] })
    })

    expect(await screen.findByText("Login page")).toBeTruthy()

    isSessionValid = true

    await act(async () => {
      await router.navigate("/orders")
    })

    expect(await screen.findByText("Orders loaded")).toBeTruthy()
    expect(router.state.location.pathname).toBe("/orders")
  })
})
