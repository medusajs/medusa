import { DataTableEmptyStateProps } from "@medusajs/ui";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

export const useGeneralEmptyState = (): DataTableEmptyStateProps => {
  const { t } = useTranslation();
  return useMemo(() => {
    const content: DataTableEmptyStateProps = {
      empty: {
        heading: t("general.noRecordsFound"),
      },
      filtered: {
        heading: t("general.noRecordsFound"),
      },
    };

    return content;
  }, [t]);
};
