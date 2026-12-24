import { Linter } from "eslint"
import * as tsParser from "@typescript-eslint/parser"
import plugin from "../index"
import { cleanupFixtureWorkspaces, createFixtureWorkspace } from "../test-utils"

afterAll(cleanupFixtureWorkspaces)

const loaderWorkspace = createFixtureWorkspace("src/modules/blog", [
  {
    rel: "index.ts",
    content: `import { Module } from "@medusajs/framework/utils"
import Service from "./service"
export default Module("blog", { service: Service })`,
  },
  { rel: "loaders/hello.ts", content: `export default async () => {}` },
])

const DEFINE_MIDDLEWARES = `import { defineMiddlewares } from "@medusajs/framework/http"
export default defineMiddlewares({ routes: [] })`

const cases: { rule: string; filename: string; code: string }[] = [
  {
    rule: "loader-must-be-exported-in-module-definition",
    filename: loaderWorkspace.resolve("loaders/hello.ts"),
    code: `export default async () => {}`,
  },
  {
    rule: "middlewares-file-location-and-name",
    filename: "src/api/middleware.ts",
    code: DEFINE_MIDDLEWARES,
  },
  {
    rule: "middlewares-file-location-and-name",
    filename: "src/api/store/middlewares.ts",
    code: DEFINE_MIDDLEWARES,
  },
  {
    rule: "middlewares-file-location-and-name",
    filename: "src/api/middlewares.ts",
    code: `export const a = 1`,
  },
  {
    rule: "route-dynamic-folder-syntax",
    filename: "src/api/store/[id-x]/route.ts",
    code: `export const GET = () => {}`,
  },
  {
    rule: "route-dynamic-folder-syntax",
    filename: "src/api/[id]/route.ts",
    code: `export const GET = () => {}`,
  },
  {
    rule: "route-file-naming",
    filename: "src/api/store/route.ts",
    code: `export const a = 1`,
  },
  {
    rule: "scheduled-job-config-required",
    filename: "src/jobs/sync.ts",
    code: `export default async () => {}`,
  },
  {
    rule: "scheduled-job-default-export-required",
    filename: "src/jobs/sync.ts",
    code: `export const a = 1`,
  },
  {
    rule: "subscriber-config-export-required",
    filename: "src/subscribers/order.ts",
    code: `export default async () => {}`,
  },
  {
    rule: "subscriber-default-export-required",
    filename: "src/subscribers/order.ts",
    code: `export const a = 1`,
  },
  {
    rule: "ui-route-file-name-page-tsx",
    filename: "src/admin/routes/custom/index.tsx",
    code: `import { defineRouteConfig } from "@medusajs/admin-sdk"
export const config = defineRouteConfig({ label: "Custom" })`,
  },
  {
    rule: "ui-route-must-have-default-export",
    filename: "src/admin/routes/custom/page.tsx",
    code: `export const a = 1`,
  },
  {
    rule: "widget-must-export-config",
    filename: "src/admin/widgets/my-widget.tsx",
    code: `export default () => null`,
  },
  {
    rule: "widget-must-have-default-export",
    filename: "src/admin/widgets/my-widget.tsx",
    code: `export const a = 1`,
  },
]

const lint = (rule: string, filename: string, code: string) =>
  new Linter({ configType: "flat", cwd: "/" }).verify(
    code,
    [
      {
        files: ["**/*.ts", "**/*.tsx"],
        languageOptions: { parser: tsParser as Linter.Parser },
        plugins: { "@medusajs": plugin as any },
        rules: { [`@medusajs/${rule}`]: "error" },
      },
    ],
    { filename: filename.startsWith("/") ? filename : `/app/${filename}` }
  )

describe("file-level problems", () => {
  it.each(cases)(
    "$rule reports $filename after leading comments",
    ({ rule, filename, code }) => {
      const messages = lint(rule, filename, `/* License */\n\n${code}`)

      expect(messages).toEqual([
        expect.objectContaining({ ruleId: `@medusajs/${rule}`, line: 3 }),
      ])
    }
  )

  it.each(cases)(
    "$rule respects a disable comment below a license header in $filename",
    ({ rule, filename, code }) => {
      const messages = lint(
        rule,
        filename,
        `/* License */\n/* eslint-disable @medusajs/${rule} */\n${code}`
      )

      expect(messages).toEqual([])
    }
  )

  it("respects a disable comment in a file that only has comments", () => {
    const rule = "widget-must-have-default-export"
    const filename = "src/admin/widgets/my-widget.tsx"

    expect(lint(rule, filename, `/* License */`)).toHaveLength(1)
    expect(
      lint(
        rule,
        filename,
        `/* License */\n/* eslint-disable @medusajs/${rule} */`
      )
    ).toEqual([])
  })
})
