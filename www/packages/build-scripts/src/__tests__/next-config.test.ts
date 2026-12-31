import type { NextConfig } from "next"
import { describe, expect, it, vi } from "vitest"
import { catchBadRedirects } from "../catch-bad-redirects.js"
import { withMdxWebpackLayers } from "../with-mdx-webpack-layers.js"

describe("catchBadRedirects", () => {
  it("returns valid redirects", () => {
    const redirects = [{ source: "/a", destination: "/b", permanent: true }]
    expect(catchBadRedirects(redirects)).toBe(redirects)
  })

  it("rejects redirects to the same path", () => {
    expect(() =>
      catchBadRedirects([{ source: "/a", destination: "/a", permanent: true }])
    ).toThrow("Redirect source and destination are the same")
  })
})

describe("withMdxWebpackLayers", () => {
  type Webpack = NonNullable<NextConfig["webpack"]>
  const babel = { loader: "babel" }
  const mdxLoader = { loader: "mdx" }
  const context = {
    defaultLoaders: { babel },
  } as unknown as Parameters<Webpack>[1]

  const createConfig = () => {
    const layerTest = { or: [/\.tsx$/] }
    return {
      layerTest,
      config: {
        module: {
          rules: [
            { test: /\.mdx$/, use: [babel, mdxLoader] },
            { test: /\.svg$/, use: [babel] },
            {
              oneOf: [
                { test: layerTest, issuerLayer: "rsc" },
                { test: layerTest, issuerLayer: "ssr" },
                { test: { or: [/\.css$/] } },
              ],
            },
          ],
        },
      },
    }
  }

  it("routes MDX files through the layers of Next.js", () => {
    const { config, layerTest } = createConfig()
    const result = withMdxWebpackLayers({}).webpack!(config, context)
    expect(result.module.rules[0].use).toEqual([mdxLoader])
    expect(result.module.rules[1].use).toEqual([babel])
    expect(layerTest.or).toEqual([/\.tsx$/, /\.mdx$/])
    expect(result.module.rules[2].oneOf[2].test.or).toEqual([/\.css$/])
  })

  it("keeps the existing configurations", () => {
    const { config } = createConfig()
    const webpack = vi.fn((webpackConfig) => webpackConfig)
    const result = withMdxWebpackLayers({ basePath: "/ui", webpack })
    result.webpack!(config, context)
    expect(result.basePath).toBe("/ui")
    expect(webpack).toHaveBeenCalledWith(config, context)
  })

  it("throws an error when the rules aren't found", () => {
    expect(() =>
      withMdxWebpackLayers({}).webpack!({ module: { rules: [] } }, context)
    ).toThrow("couldn't find Next.js code rules")
  })
})
