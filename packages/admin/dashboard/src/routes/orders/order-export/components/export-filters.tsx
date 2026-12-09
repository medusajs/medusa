import { Heading, Text } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { DataTableFilter } from "../../../../components/table/data-table/data-table-filter"
import { useOrderTableFilters } from "../../../../hooks/table/filters"
import { useFeatureFlag } from "../../../../providers/feature-flag-provider"
import { ConfigurableExportFilters } from "../../../products/product-export/components/configurable-export-filters"
import { useOrderTableAdapter } from "../../order-list/components/order-list-table/order-table-adapter"

export const ExportFilters = () => {
  const { t } = useTranslation()
  const isViewConfigEnabled = useFeatureFlag("view_configurations")

  return (
    <div>
      <Heading level="h2">{t("orders.export.filters.title")}</Heading>
      <Text size="small" className="text-ui-fg-subtle">
        {t("orders.export.filters.description")}
      </Text>

      <div className="mt-4">
        {isViewConfigEnabled ? (
          <ConfigurableOrderExportFilters />
        ) : (
          <LegacyExportFilters />
        )}
      </div>
    </div>
  )
}

const ConfigurableOrderExportFilters = () => {
  const adapter = useOrderTableAdapter()

  return <ConfigurableExportFilters adapter={adapter} />
}

const LegacyExportFilters = () => {
  const filters = useOrderTableFilters()

  return <DataTableFilter filters={filters} readonly />
}
