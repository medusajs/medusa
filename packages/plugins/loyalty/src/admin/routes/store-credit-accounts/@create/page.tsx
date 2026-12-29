import { useTranslation } from "react-i18next";
import { RouteFocusModal } from "../../../components/modals";
import { StoreCreditAccountCreateForm } from "./components/store-credit-account-create-form/store-credit-account-create-form";

const StoreCreditAccountCreate = () => {
  const { t } = useTranslation();
  return (
    <RouteFocusModal>
      <RouteFocusModal.Title asChild>
        <span className="sr-only">{t("storeCredits.create")}</span>
      </RouteFocusModal.Title>

      <RouteFocusModal.Description asChild>
        <span className="sr-only">{t("storeCredits.createDescription")}</span>
      </RouteFocusModal.Description>

      <StoreCreditAccountCreateForm />
    </RouteFocusModal>
  );
};

export const handle = {
  permissions: ["store_credit_account:create"],
};

export default StoreCreditAccountCreate;
