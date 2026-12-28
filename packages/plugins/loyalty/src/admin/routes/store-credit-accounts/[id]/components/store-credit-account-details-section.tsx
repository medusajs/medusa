import { usePermissions } from "@medusajs/dashboard/hooks";
import { Container, Text } from "@medusajs/ui";
import { CreditCard, MinusMini } from "@medusajs/icons";
import { useTranslation } from "react-i18next";

import { AdminStoreCreditAccount } from "../../../../../types";
import DisplayId from "../../../../components/display-id";
import CreditCardIcon from "./credit-card-icon";
import { ActionMenu } from "../../../../components/action-menu";

const StoreCreditAccountDetailsSection = ({
  storeCreditAccount,
}: {
  storeCreditAccount: AdminStoreCreditAccount;
}) => {
  const { t } = useTranslation();
  const { hasPermission } = usePermissions();
  const canUpdate = hasPermission("store_credit_account:update");

  if (
    !storeCreditAccount ||
    typeof storeCreditAccount.balance === "undefined"
  ) {
    return;
  }

  return (
    <Container className="flex justify-between gap-x-2 px-6 py-6">
      <Text
        weight="plus"
        size="xlarge"
        className="text-ui-fg-base flex gap-x-4"
      >
        <div className="flex items-center gap-x-2">
          <CreditCardIcon className="inline" />{" "}
        </div>
        <div>
          <div className="text-ui-fg-subtle">
            {t("storeCredits.currencyAccount", {
              currency: storeCreditAccount.currency_code.toUpperCase(),
            })}
          </div>
          <div className="text-ui-fg-base">
            <Text
              weight="regular"
              size="small"
              className="text-ui-fg-base flex gap-x-4"
            >
              <DisplayId id={storeCreditAccount.id} />
            </Text>
          </div>
        </div>
      </Text>

      {canUpdate && (
        <div className="flex items-center gap-x-4">
          <ActionMenu
            groups={[
              {
                actions: [
                  {
                    icon: <CreditCard />,
                    label: t("storeCredits.credit.action"),
                    to: "credit",
                  },
                  {
                    icon: <MinusMini />,
                    label: t("storeCredits.debit.action"),
                    to: "debit",
                    disabled: !Number(storeCreditAccount.balance),
                  },
                ],
              },
            ]}
          />
        </div>
      )}
    </Container>
  );
};

export default StoreCreditAccountDetailsSection;
