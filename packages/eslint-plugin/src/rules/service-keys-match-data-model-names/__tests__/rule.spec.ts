import { rule } from "../rule"
import {
  cleanupFixtureWorkspaces,
  createFixtureWorkspace,
  createRuleTester,
} from "../../../test-utils"

afterAll(cleanupFixtureWorkspaces)

const ruleTester = createRuleTester()

const defineModel = (declaration: string) => `
import { model } from "@medusajs/framework/utils"
${declaration}
`

const workspace = createFixtureWorkspace("src/modules/importer", [
  {
    rel: "models/import-run.ts",
    content: defineModel(`
const ImportRun = model.define("woo_import_run", { id: model.id().primaryKey() })
export default ImportRun
`),
  },
  {
    rel: "models/import-item.ts",
    content: defineModel(`
export const ImportItem = model
  .define("woo_import_item", { id: model.id().primaryKey() })
  .indexes([{ on: ["id"] }])
`),
  },
  {
    rel: "models/post.ts",
    content: defineModel(
      `export default model.define("post", { id: model.id().primaryKey() })`
    ),
  },
  {
    rel: "models/address.ts",
    content: defineModel(`
export const Address = model.define(
  { name: "address", tableName: "importer_address" },
  { id: model.id().primaryKey() }
)
`),
  },
  {
    rel: "models/dynamic.ts",
    content: defineModel(`
import { getName } from "../names"
export const Dynamic = model.define(getName(), { id: model.id().primaryKey() })
`),
  },
  {
    rel: "models/legacy.ts",
    content: `export class Legacy {}`,
  },
  {
    rel: "models/cycle-a.ts",
    content: `export * from "./cycle-b"`,
  },
  {
    rel: "models/cycle-b.ts",
    content: `export * from "./cycle-a"`,
  },
  {
    rel: "models/index.ts",
    content: `
export { default as ImportRun } from "./import-run"
export { default as Post } from "./post"
export * from "./import-item"
`,
  },
])

const filename = workspace.resolve("service.ts")

const service = (imports: string, models: string) => `
import { MedusaService } from "@medusajs/framework/utils"
${imports}
class ImporterService extends MedusaService(${models}) {}
export default ImporterService
`

const inline = (declaration: string, models: string) => `
import { MedusaService, model } from "@medusajs/framework/utils"
${declaration}
class MyService extends MedusaService(${models}) {}
`

const mismatch = (key: string, modelName: string) => ({
  messageId: "keyMismatch" as const,
  data: { key, modelName },
})

ruleTester.run("service-keys-match-data-model-names", rule, {
  valid: [
    {
      name: "key matches an imported model",
      filename,
      code: service(
        `import WooImportRun from "./models/import-run"`,
        `{ WooImportRun }`
      ),
    },
    {
      name: "only the key matters, not the imported binding",
      filename,
      code: service(
        `import ImportRun from "./models/import-run"`,
        `{ WooImportRun: ImportRun }`
      ),
    },
    {
      name: "first letter casing is ignored",
      filename,
      code: service(`import post from "./models/post"`, `{ post }`),
    },
    {
      name: "plural keys generate the same methods as the model name",
      filename,
      code: service(`import Post from "./models/post"`, `{ Posts: Post }`),
    },
    {
      name: "plural keys of names ending in y",
      code: inline(
        `const Category = model.define("category", {})`,
        `{ Categories: Category }`
      ),
    },
    {
      name: "plural model name with a singular key",
      code: inline(`const Post = model.define("posts", {})`, `{ Post }`),
    },
    {
      name: "name takes precedence over tableName",
      filename,
      code: service(
        `import { Address } from "./models/address"`,
        `{ Address }`
      ),
    },
    {
      name: "schema prefix is not part of the model name",
      code: inline(`const Post = model.define("blog.post", {})`, `{ Post }`),
    },
    {
      name: "PascalCase model name",
      code: inline(
        `const BlogPost = model.define("BlogPost", {})`,
        `{ BlogPost }`
      ),
    },
    {
      name: "unresolvable models are skipped",
      filename,
      code: service(
        `
import { Dynamic } from "./models/dynamic"
import { Legacy } from "./models/legacy"
import { Missing } from "./models/missing"
import { Cyclic } from "./models/cycle-a"
import { Aliased } from "@models"
`,
        `{ Foo: Dynamic, Bar: Legacy, Baz: Missing, Qux: Cyclic, Quux: Aliased, ...rest }`
      ),
    },
    {
      name: "no models",
      code: inline("", ""),
    },
    {
      name: "MedusaService from another package",
      code: `
import { model } from "@medusajs/framework/utils"
import { MedusaService } from "./my-service"
const Post = model.define("blog_post", {})
class MyService extends MedusaService({ Post }) {}
`,
    },
    {
      name: "model from another package",
      code: `
import { MedusaService } from "@medusajs/framework/utils"
import { model } from "./my-model"
const Post = model.define("blog_post", {})
class MyService extends MedusaService({ Post }) {}
`,
    },
  ],
  invalid: [
    {
      name: "default-exported model",
      filename,
      code: service(
        `import WooImportRun from "./models/import-run"`,
        `{ ImportRun: WooImportRun }`
      ),
      errors: [mismatch("ImportRun", "WooImportRun")],
    },
    {
      name: "shorthand key and chained model methods",
      filename,
      code: service(
        `import { ImportItem } from "./models/import-item"`,
        `{ ImportItem }`
      ),
      errors: [mismatch("ImportItem", "WooImportItem")],
    },
    {
      name: "barrel re-exports, reporting only the mismatched keys",
      filename,
      code: service(
        `import { ImportItem, ImportRun, Post } from "./models"`,
        `{ ImportItem, ImportRun, Post }`
      ),
      errors: [
        mismatch("ImportItem", "WooImportItem"),
        mismatch("ImportRun", "WooImportRun"),
      ],
    },
    {
      name: "import path with a .js extension",
      filename,
      code: service(
        `import ImportRun from "./models/import-run.js"`,
        `{ ImportRun }`
      ),
      errors: [mismatch("ImportRun", "WooImportRun")],
    },
    {
      name: "models object declared separately",
      code: inline(
        `
const Post = model.define("blog_post", {})
const models = { Post }
`,
        `models`
      ),
      errors: [mismatch("Post", "BlogPost")],
    },
    {
      name: "name held in a constant",
      code: inline(
        `
const NAME = "blog_post"
const Post = model.define(NAME, {})
`,
        `{ Post }`
      ),
      errors: [mismatch("Post", "BlogPost")],
    },
    {
      name: "tableName is used when there's no name",
      code: inline(
        `const Post = model.define({ tableName: "blog_post" }, {})`,
        `{ Post }`
      ),
      errors: [mismatch("Post", "BlogPost")],
    },
    {
      name: "aliased imports and string key",
      code: `
import { MedusaService as MS, model as m } from "@medusajs/framework/utils"
const Post = m.define("blog_post", {})
class MyService extends MS({ "Post": Post }) {}
`,
      errors: [mismatch("Post", "BlogPost")],
    },
  ],
})
