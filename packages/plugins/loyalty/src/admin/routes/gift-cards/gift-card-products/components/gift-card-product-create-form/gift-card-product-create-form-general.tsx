import { Input, Text, Textarea } from "@medusajs/ui";
import { UseFormReturn } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Form } from "../../../../../components/form";
import { HandleInput } from "../../../../../components/handle-input";
import { ProductCreateSchemaType } from "./types";

type GiftCardProductCreateFormGeneralProps = {
  form: UseFormReturn<ProductCreateSchemaType>;
  children: React.ReactNode;
};

export const GiftCardProductCreateFormGeneral = ({
  form,
  children,
}: GiftCardProductCreateFormGeneralProps) => {
  const { t } = useTranslation();
  return (
    <div
      id="general"
      className="grid grid-cols-1 gap-y-6 gap-x-4 md:grid-cols-2"
    >
      <div>
        <Text className="txt-small-plus text-ui-fg-base" weight="plus">
          {t("giftCards.generalDetails")}
        </Text>
        <Text className="txt-small text-ui-fg-muted">
          {t("giftCardProducts.generalDetailsHint")}
        </Text>
      </div>

      <div className="flex flex-col gap-y-4">
        <Form.Field
          control={form.control}
          name="title"
          render={({ field }) => {
            return (
              <Form.Item>
                <Form.Label className="font-normal">
                  {t("fields.title")}
                </Form.Label>
                <Form.Control>
                  <Input
                    {...field}
                    placeholder={t("giftCardProducts.titlePlaceholder")}
                  />
                </Form.Control>
              </Form.Item>
            );
          }}
        />

        <Form.Field
          control={form.control}
          name="subtitle"
          render={({ field }) => {
            return (
              <Form.Item>
                <Form.Label className="font-normal" optional>
                  {t("fields.subtitle")}
                </Form.Label>
                <Form.Control>
                  <Input
                    {...field}
                    placeholder={t("giftCardProducts.subtitlePlaceholder")}
                  />
                </Form.Control>
              </Form.Item>
            );
          }}
        />

        <Form.Field
          control={form.control}
          name="handle"
          render={({ field }) => {
            return (
              <Form.Item>
                <Form.Label className="font-normal" optional>
                  {t("fields.handle")}
                </Form.Label>
                <Form.Control>
                  <HandleInput {...field} placeholder="medusa-gift-card" />
                </Form.Control>
              </Form.Item>
            );
          }}
        />

        <Form.Field
          control={form.control}
          name="description"
          render={({ field }) => {
            return (
              <Form.Item>
                <Form.Label className="font-normal" optional>
                  {t("fields.description")}
                </Form.Label>
                <Form.Control>
                  <Textarea
                    {...field}
                    placeholder={t("giftCardProducts.descriptionPlaceholder")}
                  />
                </Form.Control>
              </Form.Item>
            );
          }}
        />

        {children}
      </div>
    </div>
  );
};
