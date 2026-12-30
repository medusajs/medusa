import "dotenv/config"
import path from "path"
import { sidebars } from "../sidebar.mjs"
import {
  generateEditedDates,
  generateLlmsFull,
  generateSidebar,
  generateSitemapUrls,
  copyMdxToPublic,
} from "build-scripts"
import {
  addUrlToRelativeLink,
  changeLinksToHtmlMdPlugin,
  crossProjectLinksPlugin,
  localLinksRehypePlugin,
  prerequisitesLinkFixerPlugin,
} from "remark-rehype-plugins"

const appsDir = path.join(process.cwd(), "..")
const appUrlPrefixes = {
  book: "",
  resources: "/resources",
  "api-reference": "/api",
  ui: "/ui",
}

function getPlugins(dir, baseUrl) {
  const [app, section] = path.relative(appsDir, dir).split(path.sep)
  const appDir = path.join(appsDir, app)
  const basePath = section === "references" ? appDir : path.join(appDir, "app")

  return {
    before: [
      [
        crossProjectLinksPlugin,
        {
          baseUrl,
          projectUrls: {
            docs: {
              url: baseUrl,
              path: "",
            },
          },
          useBaseUrl: true,
        },
      ],
      [localLinksRehypePlugin, { basePath }],
      [prerequisitesLinkFixerPlugin, { basePath, checkLinksType: "value" }],
    ],
    after: [
      [addUrlToRelativeLink, { url: `${baseUrl}${appUrlPrefixes[app]}` }],
      [changeLinksToHtmlMdPlugin],
    ],
  }
}

async function main() {
  await generateEditedDates()
  await generateSidebar(sidebars, {
    addNumbering: true,
  })
  await generateSitemapUrls()
  const baseUrl =
    process.env.NEXT_PUBLIC_PROD_BASE_URL ||
    process.env.NEXT_PUBLIC_BASE_URL ||
    "https://docs.medusajs.com"
  if (process.env.CLOUDFLARE_ENV) {
    await copyMdxToPublic({
      srcDir: path.join(process.cwd(), "app"),
      destDir: path.join(process.cwd(), "public", "raw-mdx"),
    })
  }
  await generateLlmsFull({
    outputPath: path.join(process.cwd(), "public", "llms-full.txt"),
    scanDirs: [
      {
        dir: path.join(process.cwd(), "app"),
      },
      {
        dir: path.join(
          process.cwd(),
          "..",
          "resources",
          "app",
          "commerce-modules"
        ),
        allowedFilesPatterns: [
          /^(?!.*\/(workflows|js-sdk|extend|admin-widget-zones)\/).*$/,
        ],
      },
      {
        dir: path.join(
          process.cwd(),
          "..",
          "resources",
          "app",
          "infrastructure-modules"
        ),
      },
      {
        dir: path.join(
          process.cwd(),
          "..",
          "resources",
          "references",
          "core_flows"
        ),
        allowedFilesPatterns: [/Workflows_[^.]+\/functions/],
        generator: {
          name: "workflows",
          options: {
            baseUrl: `${baseUrl}/resources`,
          },
        },
      },
      {
        dir: path.join(
          process.cwd(),
          "..",
          "resources",
          "references",
          "core_flows"
        ),
        allowedFilesPatterns: [/Steps_[^.]+\/functions/],
        generator: {
          name: "steps",
          options: {
            baseUrl: `${baseUrl}/resources`,
          },
        },
      },
      {
        dir: path.join(
          process.cwd(),
          "..",
          "resources",
          "references",
          "modules",
          "events"
        ),
      },
      {
        dir: path.join(process.cwd(), "..", "resources", "app", "medusa-cli"),
      },
      {
        dir: path.join(process.cwd(), "..", "resources", "app", "medusa-cli"),
      },
      {
        dir: path.join(process.cwd(), "..", "resources", "app", "js-sdk"),
      },
      {
        dir: path.join(process.cwd(), "..", "resources", "app", "examples"),
      },
      {
        dir: path.join(
          process.cwd(),
          "..",
          "resources",
          "app",
          "how-to-tutorials"
        ),
      },
      {
        dir: path.join(process.cwd(), "..", "resources", "app", "integrations"),
      },
      {
        dir: path.join(process.cwd(), "..", "resources", "app", "plugins"),
      },
      {
        dir: path.join(
          process.cwd(),
          "..",
          "resources",
          "references",
          "js_sdk",
          "admin"
        ),
        allowedFilesPatterns: [/\/methods\//],
        generator: {
          name: "jsSdk",
          options: {
            baseUrl: `${baseUrl}/resources`,
            type: "Admin",
          },
        },
      },
      {
        dir: path.join(
          process.cwd(),
          "..",
          "resources",
          "references",
          "js_sdk",
          "auth"
        ),
        allowedFilesPatterns: [/\/methods\//],
        generator: {
          name: "jsSdk",
          options: {
            baseUrl: `${baseUrl}/resources`,
            type: "Auth",
          },
        },
      },
      {
        dir: path.join(
          process.cwd(),
          "..",
          "resources",
          "references",
          "js_sdk",
          "store"
        ),
        allowedFilesPatterns: [/\/properties\//],
        generator: {
          name: "jsSdk",
          options: {
            baseUrl: `${baseUrl}/resources`,
            type: "Store",
          },
        },
      },
      {
        dir: path.join(
          process.cwd(),
          "..",
          "resources",
          "app",
          "admin-components"
        ),
      },
      {
        dir: path.join(
          process.cwd(),
          "..",
          "resources",
          "app",
          "service-factory-reference"
        ),
      },
      {
        dir: path.join(
          process.cwd(),
          "..",
          "resources",
          "app",
          "nextjs-starter",
          "guides"
        ),
      },
      {
        dir: path.join(process.cwd(), "..", "api-reference", "markdown"),
      },
      {
        dir: path.join(
          process.cwd(),
          "..",
          "api-reference",
          "specs",
          "admin",
          "paths"
        ),
        ext: "yaml",
        generator: {
          name: "apiRef",
          options: {
            baseUrl: `${baseUrl}/api/admin`,
            type: "Admin",
          },
        },
      },
      {
        dir: path.join(
          process.cwd(),
          "..",
          "api-reference",
          "specs",
          "store",
          "paths"
        ),
        ext: "yaml",
        generator: {
          name: "apiRef",
          options: {
            baseUrl: `${baseUrl}/api/store`,
            type: "Store",
          },
        },
      },
      {
        dir: path.join(process.cwd(), "..", "ui", "app"),
        options: {
          parserOptions: {
            ComponentExample: {
              examplesBasePath: path.join(
                process.cwd(),
                "..",
                "ui",
                "specs",
                "examples"
              ),
            },
            ComponentReference: {
              specsPath: path.join(
                process.cwd(),
                "..",
                "ui",
                "specs",
                "components"
              ),
            },
          },
        },
        allowedFilesPatterns: [/^(?!.*\/(colors|icons|hooks)\/).*$/],
      },
      {
        dir: path.join(process.cwd(), "..", "resources", "app", "recipes"),
      },
    ].map((scanDir) => ({
      ...scanDir,
      options: {
        ...scanDir.options,
        plugins: getPlugins(scanDir.dir, baseUrl),
      },
    })),
  })
}

void main()
