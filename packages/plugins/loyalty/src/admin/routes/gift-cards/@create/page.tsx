import { useTranslation } from "react-i18next";
import { RouteFocusModal } from "../../../components/modals";
import { useStore } from "../../../hooks/api/store";
import { GiftCardCreateForm } from "../components/gift-card-create-form/gift-card-create-form";

const GiftCardCreate = () => {
  const { t } = useTranslation();
  const { store, isLoading } = useStore({});

  return (
    <RouteFocusModal>
      <RouteFocusModal.Title asChild>
        <span className="sr-only">{t("giftCards.createGiftCard")}</span>
      </RouteFocusModal.Title>

      <RouteFocusModal.Description asChild>
        <span className="sr-only">{t("giftCards.createDescription")}</span>
      </RouteFocusModal.Description>

      {!isLoading && <GiftCardCreateForm store={store!} />}
    </RouteFocusModal>
  );
};

export const handle = {
  permissions: ["gift_card:create", "store:read"],
};

export default GiftCardCreate;
