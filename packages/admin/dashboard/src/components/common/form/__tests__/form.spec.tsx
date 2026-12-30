// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { FormProvider, useForm } from "react-hook-form"
import { afterEach, describe, expect, it, vi } from "vitest"

import { Form } from "../form"

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}))

const OptionalField = () => {
  const form = useForm({ defaultValues: { title: "" } })

  return (
    <Form {...form}>
      <Form.Field
        control={form.control}
        name="title"
        render={() => (
          <Form.Item>
            <Form.Label optional>Title</Form.Label>
          </Form.Item>
        )}
      />
    </Form>
  )
}

describe("Form", () => {
  afterEach(() => {
    cleanup()
  })

  it("should not attach its parts to react-hook-form's shared FormProvider", () => {
    expect(Form).not.toBe(FormProvider)
    expect(FormProvider).not.toHaveProperty("Label")
    expect(FormProvider).not.toHaveProperty("Field")
  })

  it("should render the optional marker in the admin language", () => {
    render(<OptionalField />)

    expect(screen.getByText("(fields.optional)")).toBeTruthy()
  })
})
