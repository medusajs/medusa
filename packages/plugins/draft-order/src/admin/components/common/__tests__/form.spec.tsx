import { renderToStaticMarkup } from "react-dom/server"
import { FormProvider, useForm } from "react-hook-form"

import { Form } from "../form"

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => `t(${key})` }),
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
  it("should not attach its parts to react-hook-form's shared FormProvider", () => {
    expect(Form).not.toBe(FormProvider)
    expect(FormProvider).not.toHaveProperty("Label")
    expect(FormProvider).not.toHaveProperty("Field")
  })

  it("should render the optional marker in the admin language", () => {
    const html = renderToStaticMarkup(<OptionalField />)

    expect(html).toContain("(t(fields.optional))")
    expect(html).not.toContain("(Optional)")
  })
})
