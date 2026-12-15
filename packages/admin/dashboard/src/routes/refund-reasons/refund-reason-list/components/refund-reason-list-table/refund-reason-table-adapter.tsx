import { HttpTypes } from "@medusajs/types"
import { TFunction } from "i18next"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"
import { useRefundReasons } from "../../../../../hooks/api"
import {
  createTableAdapter,
  TableAdapter,
} from "../../../../../lib/table/table-adapters"
import { RefundReasonListTableActions } from "./refund-reason-list-table-actions"
import { keepPreviousDataForFields } from "../../../../../lib/keep-previous-data-for-fields"

export function createRefundReasonTableAdapter({
  t,
}: {
  t: TFunction<"translation", undefined>
}): TableAdapter<HttpTypes.AdminRefundReason> {
  return createTableAdapter<HttpTypes.AdminRefundReason>({
    entity: "refund-reasons",
    queryPrefix: "rfr",
    pageSize: 20,
    emptyState: {
      empty: { heading: t("general.noRecordsMessage") },
      filtered: {
        heading: t("general.noRecordsMessage"),
        description: t("general.noRecordsMessageFiltered"),
      },
    },
    useData: (fields, params) => {
      const { refund_reasons, count, isError, error, isLoading } =
        useRefundReasons(
          { fields, ...params },
          {
            placeholderData: keepPreviousDataForFields(fields),
          }
        )
      return { data: refund_reasons, count, isLoading, isError, error }
    },
    getRowHref: (row) => `/settings/refund-reasons/${row.id}/edit`,
    renderRowActions: (row) => (
      <RefundReasonListTableActions refundReason={row} />
    ),
    transformColumns: (columns) => {
      const ALLOWED_FILTERS = ["id", "created_at", "updated_at", "deleted_at"]
      return columns.map((column) => ({
        ...column,
        filter: !ALLOWED_FILTERS.includes(column.field)
          ? { ...column.filter, enabled: false }
          : column.filter,
      }))
    },
  })
}

// eslint-disable-next-line max-len
export function useRefundReasonTableAdapter(): TableAdapter<HttpTypes.AdminRefundReason> {
  const { t } = useTranslation()
  return useMemo(() => createRefundReasonTableAdapter({ t }), [t])
}
