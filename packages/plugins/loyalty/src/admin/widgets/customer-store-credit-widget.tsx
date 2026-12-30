import { defineWidgetConfig } from "@medusajs/admin-sdk";
import { usePermissions } from "@medusajs/dashboard/hooks";
import { Button, Container } from "@medusajs/ui";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";
import { Header } from "../components/header";
import { NoRecords } from "../components/no-records";
import { SidebarLink } from "../components/sidebar-link";
import { useStoreCreditAccounts } from "../hooks/api/store-credit-accounts";
import CreditCardIcon from "../routes/store-credit-accounts/[id]/components/credit-card-icon";
import { formatAmount } from "../utils/format-amount";

const CustomerStoreCreditWidget = () => {
  const { t } = useTranslation();
  const params = useParams();
  const { hasPermission } = usePermissions();
  const canRead = hasPermission("store_credit_account:read");
  const canCreate = hasPermission("store_credit_account:create");

  const { store_credit_accounts: storeCreditAccounts, isPending } =
    useStoreCreditAccounts(
      {
        customer_id: params.id!,
      },
      { enabled: canRead }
    );

  if (!canRead || isPending) {
    return null;
  }

  const createHref = `/store-credit-accounts/create?prefill_customer_id=${params.id}`;

  return (
    <Container className="p-0">
      <Header
        title={t("storeCredits.accounts")}
        actions={
          canCreate
            ? [
                {
                  type: "custom",
                  children: (
                    <Link to={createHref}>
                      <Button variant="secondary" size="small">
                        {t("actions.create")}
                      </Button>
                    </Link>
                  ),
                },
              ]
            : []
        }
      />

      {!storeCreditAccounts?.length && (
        <NoRecords
          className="border-t"
          title={t("storeCredits.customerWidget.emptyHeading")}
          message={
            canCreate
              ? t("storeCredits.customerWidget.emptyDescription")
              : t("storeCredits.customerWidget.emptyDescriptionReadOnly")
          }
          icon={null}
        />
      )}

      {storeCreditAccounts?.map((storeCreditAccount) => (
        <SidebarLink
          icon={<CreditCardIcon className="w-[32px] h-[24px]" />}
          key={storeCreditAccount.id}
          labelKey={t("storeCredits.currencyAccount", {
            currency: storeCreditAccount.currency_code.toUpperCase(),
          })}
          descriptionKey={formatAmount(
            (storeCreditAccount.balance as number) ?? 0,
            storeCreditAccount.currency_code
          )}
          to={`/store-credit-accounts/${storeCreditAccount.id}`}
        />
      ))}
    </Container>
  );
};

export const config = defineWidgetConfig({
  zone: "customer.details.side.after",
  id: "medusa:customer-store-credit-widget",
});

export default CustomerStoreCreditWidget;
