import { Container } from "@medusajs/ui";

import { Share } from "@medusajs/icons";
import { useTranslation } from "react-i18next";
import { Header } from "../../../../components/header";

function StoreCreditAccountCodeSection({ code }: { code?: string }) {
  const { t } = useTranslation();
  if (!code) {
    return null;
  }

  return (
    <Container className="p-0">
      <Header title={t("storeCredits.accountCode")} />

      <div className="flex items-center gap-x-4 px-6 mb-2">
        <Share className="inline" />
        <div className="text-ui-fg-subtle text-sm">{code}</div>
      </div>
    </Container>
  );
}

export default StoreCreditAccountCodeSection;
