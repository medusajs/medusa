import { z } from "@medusajs/framework/zod";
import { getI18n } from "react-i18next";

export const GiftCardCreateSchema = z.object({
  value: z
    .object({
      value: z.string(),
      float: z.number().nullable(),
    })
    .refine((value) => value.float !== null && value.float > 0, {
      error: () => getI18n().t("validation.mustBePositive"),
    }),
  currency_code: z.string({
    error: () => getI18n().t("giftCards.validation.currencyRequired"),
  }),
  expires_at: z.date().nullable().optional(),
  note: z.string().optional(),
  metadata: z.record(z.string(), z.string()).optional(),
});
