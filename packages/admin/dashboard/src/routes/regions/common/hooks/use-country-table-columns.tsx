import { createColumnHelper } from "@tanstack/react-table"
import { DataTableFeatures } from "../../../../components/table/data-table/data-table-features"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"

import {
  StaticCountry,
  getCountryDisplayName,
} from "../../../../lib/data/countries"

const columnHelper = createColumnHelper<DataTableFeatures, StaticCountry>()

export const useCountryTableColumns = () => {
  const { t } = useTranslation()

  return useMemo(
    () => [
      columnHelper.accessor("display_name", {
        header: t("fields.name"),
        cell: ({ row }) => getCountryDisplayName(row.original),
      }),
      columnHelper.accessor("iso_2", {
        header: t("fields.code"),
        cell: ({ getValue }) => <span className="uppercase">{getValue()}</span>,
      }),
    ],
    [t]
  )
}
