import { Heading, Text } from "@medusajs/ui"
import { DataTableFilter } from "../../../../components/table/data-table/data-table-filter"
import { useTranslation } from "react-i18next"
import { useProductTableFilters } from "../../../../hooks/table/filters"
import { useFeatureFlag } from "../../../../providers/feature-flag-provider"
import { ConfigurableExportFilters } from "../../../../components/table/configurable-data-table"
import { useProductTableAdapter } from "../../product-list/components/product-list-table/product-table-adapter"

export const ExportFilters = () => {
  const { t } = useTranslation()
  const isViewConfigEnabled = useFeatureFlag("view_configurations")

  return (
    <div>
      <Heading level="h2">{t("products.export.filters.title")}</Heading>
      <Text size="small" className="text-ui-fg-subtle">
        {t("products.export.filters.description")}
      </Text>

      <div className="mt-4">
        {isViewConfigEnabled ? (
          <ConfigurableProductExportFilters />
        ) : (
          <LegacyExportFilters />
        )}
      </div>
    </div>
  )
}

const ConfigurableProductExportFilters = () => {
  const adapter = useProductTableAdapter()

  return <ConfigurableExportFilters adapter={adapter} />
}

const LegacyExportFilters = () => {
  const filters = useProductTableFilters()

  return <DataTableFilter filters={filters} readonly />
}
