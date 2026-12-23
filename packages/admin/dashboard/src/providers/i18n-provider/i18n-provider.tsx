import { I18nProvider as Provider } from "@medusajs/ui"
import { PropsWithChildren, useEffect } from "react"
import { useTranslation } from "react-i18next"
import { formatLocaleCode } from "../../i18n/config"
import { languages } from "../../i18n/languages"

type I18nProviderProps = PropsWithChildren

export const I18nProvider = ({ children }: I18nProviderProps) => {
  const { i18n } = useTranslation()

  const currentLanguage =
    languages.find((lan) => lan.code === i18n.language) || languages[0]
  const locale = currentLanguage.code
  const direction = currentLanguage.ltr ? "ltr" : "rtl"

  useEffect(() => {
    document.documentElement.setAttribute("dir", direction)
  }, [direction])

  useEffect(() => {
    document.documentElement.setAttribute("lang", formatLocaleCode(locale))
  }, [locale])

  return <Provider locale={formatLocaleCode(locale)}>{children}</Provider>
}
