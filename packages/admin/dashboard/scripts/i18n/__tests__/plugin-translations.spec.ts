import fs from "fs"
import path from "path"
import { describe, expect, test } from "vitest"

import pluralConfig from "../../../src/i18n/plural-config.json"
import { getExpectedEntries, PACKAGES } from "../sync-translations.js"

const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/

const packages: Record<string, string> = PACKAGES
const plugins = Object.keys(packages).filter((name) => name !== "dashboard")

const readJson = (dir: string, file: string) =>
  JSON.parse(fs.readFileSync(path.join(dir, file), "utf-8"))

const getLocaleFiles = (dir: string) =>
  fs
    .readdirSync(dir)
    .filter((file) => file.endsWith(".json") && file !== "$schema.json")
    .sort()

const getKeys = (obj: any, prefix = ""): string[] =>
  Object.entries(obj).flatMap(([key, value]) =>
    value && typeof value === "object"
      ? getKeys(value, `${prefix}${key}.`)
      : [`${prefix}${key}`]
  )

const getExpectedKeys = (en: any, forms: string[], prefix = ""): string[] =>
  getExpectedEntries(en, forms).flatMap(([key, value]: [string, any]) =>
    value && typeof value === "object"
      ? getExpectedKeys(value, forms, `${prefix}${key}.`)
      : [`${prefix}${key}`]
  )

const getSourceFiles = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(dir, entry.name)

    if (entry.isDirectory()) {
      return entry.name === "__tests__" ? [] : getSourceFiles(entryPath)
    }

    return /\.tsx?$/.test(entry.name) ? [entryPath] : []
  })

describe.each(plugins)("%s translations", (name) => {
  const dir = packages[name]
  const en = readJson(dir, "en.json")
  const dashboardEn = readJson(packages.dashboard, "en.json")

  test("has and loads a file for every dashboard locale", () => {
    const files = getLocaleFiles(packages.dashboard)
    const index = fs.readFileSync(path.join(dir, "../index.ts"), "utf-8")

    expect(getLocaleFiles(dir)).toEqual(files)
    files.forEach((file) => {
      const locale = file.replace(".json", "")

      expect(index).toContain(`from "./json/${file}"`)
      expect(index).toMatch(
        new RegExp(`\\b${locale}: \\{\\s*translation: ${locale},`)
      )
    })
  })

  test("doesn't redefine dashboard keys", () => {
    const dashboardKeys = new Set(getKeys(dashboardEn))

    expect(getKeys(en).filter((key) => dashboardKeys.has(key))).toEqual([])
  })

  test.each(getLocaleFiles(dir))("%s only has keys from en.json", (file) => {
    const forms =
      pluralConfig[file.replace(".json", "") as keyof typeof pluralConfig]
    const expected = new Set(getExpectedKeys(en, forms))

    expect(
      getKeys(readJson(dir, file)).filter((key) => !expected.has(key))
    ).toEqual([])
  })

  test("defines every key the plugin uses, in the plugin or the dashboard", () => {
    const defined = new Set(
      [...getKeys(en), ...getKeys(dashboardEn)].flatMap((key) => [
        key,
        key.replace(PLURAL_SUFFIX, ""),
      ])
    )
    const used = getSourceFiles(path.join(dir, "../..")).flatMap((file) =>
      [...fs.readFileSync(file, "utf-8").matchAll(/\bt\(\s*"([^"]+)"/g)].map(
        ([, key]) => key
      )
    )

    expect(used.length).toBeGreaterThan(0)
    expect(used.filter((key) => !defined.has(key))).toEqual([])
  })
})
