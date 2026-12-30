import {
  ComponentPropsWithoutRef,
  forwardRef,
  useImperativeHandle,
  useMemo,
  useRef,
} from "react"
import { useTranslation } from "react-i18next"
import { formatLocaleCode } from "../../../i18n/config"
import { countries, getCountryDisplayName } from "../../../lib/data/countries"
import { Combobox } from "../combobox"

export const CountrySelect = forwardRef<
  HTMLInputElement,
  Omit<
    ComponentPropsWithoutRef<typeof Combobox>,
    "options" | "multiple" | "value" | "onChange"
  > & {
    placeholder?: string
    defaultValue?: string
    allowClear?: boolean
    value?: string
    onChange?: (value: string | undefined) => void
  }
>(
  (
    { placeholder, defaultValue, allowClear, onChange, value, ...props },
    ref
  ) => {
    const { t, i18n } = useTranslation()
    const innerRef = useRef<HTMLInputElement>(null)

    useImperativeHandle(ref, () => innerRef.current as HTMLInputElement)

    const options = useMemo(
      () =>
        countries
          .map((country) => ({
            label: getCountryDisplayName(country),
            value: country.iso_2.toLowerCase(),
          }))
          .sort((a, b) =>
            a.label.localeCompare(b.label, formatLocaleCode(i18n.language))
          ),
      [i18n.language]
    )

    return (
      <Combobox
        {...props}
        ref={innerRef}
        value={value || ""}
        onChange={(newValue) => onChange?.(newValue || "")}
        options={options}
        placeholder={placeholder || t("fields.selectCountry")}
        allowClear={allowClear}
      />
    )
  }
)

CountrySelect.displayName = "CountrySelect"
