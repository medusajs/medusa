import i18next, { TFunction } from "i18next"
import { beforeAll, describe, expect, it } from "vitest"

import { defaultI18nOptions } from "../../../i18n/config"
import en from "../../../i18n/translations/en.json"
import { formatReferenceCounts } from "./format-reference-counts"

describe("formatReferenceCounts", () => {
  let t: TFunction

  beforeAll(async () => {
    // Another language, to also cover models that are only translated in English.
    t = await i18next.createInstance().init({
      ...defaultI18nOptions,
      lng: "fr",
      resources: { en: { translation: en }, fr: { translation: {} } },
    })
  })

  it.each([
    [undefined, ""],
    [{}, ""],
    [{ product_image: 1 }, "1 product image"],
    [{ brand: 1, product_image: 2 }, "2 product images, 1 brand"],
    [{ brand: 2 }, "2 brand"],
    [
      { product_image: 2, product_category: 3, brand: 3 },
      "3 brand, 3 product category, 2 product images",
    ],
  ])("formats %j as %j", (referenceCounts, expected) => {
    expect(
      formatReferenceCounts(referenceCounts as Record<string, number>, t)
    ).toBe(expected)
  })
})
