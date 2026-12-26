import { DataTableEmptyStateProps } from "@medusajs/ui";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

export const useSalesChannelTableEmptyState = (): DataTableEmptyStateProps => {
  const { t } = useTranslation();
  return useMemo(() => {
    const content: DataTableEmptyStateProps = {
      empty: {
        heading: t("salesChannels.list.empty.heading"),
        description: t("salesChannels.list.empty.description"),
      },
      filtered: {
        heading: t("general.noResultsTitle"),
        description: t("salesChannels.list.filtered.description"),
      },
    };

    return content;
  }, [t]);
};
