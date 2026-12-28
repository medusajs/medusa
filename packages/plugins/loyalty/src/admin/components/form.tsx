import { InformationCircleSolid } from "@medusajs/icons";
import {
  Hint as HintComponent,
  Label as LabelComponent,
  Text,
  Tooltip,
  clx,
} from "@medusajs/ui";
import { Label as RadixLabel, Slot } from "radix-ui";
import React, {
  ReactNode,
  createContext,
  forwardRef,
  useContext,
  useId,
} from "react";
import {
  Controller,
  ControllerProps,
  FieldPath,
  FieldValues,
  FormProvider,
  useFormContext,
  useFormState,
} from "react-hook-form";
import { useTranslation } from "react-i18next";

const Provider: typeof FormProvider = (props) => <FormProvider {...props} />;

type FormFieldContextValue<
  TFieldValues extends FieldValues = FieldValues,
  TName extends FieldPath<TFieldValues> = FieldPath<TFieldValues>
> = {
  name: TName;
};

const FormFieldContext = createContext<FormFieldContextValue>(
  {} as FormFieldContextValue
);

const Field = <
  TFieldValues extends FieldValues = FieldValues,
  TName extends FieldPath<TFieldValues> = FieldPath<TFieldValues>
>({
  ...props
}: ControllerProps<TFieldValues, TName>) => {
  return (
    <FormFieldContext.Provider value={{ name: props.name }}>
      <Controller {...props} />
    </FormFieldContext.Provider>
  );
};

type FormItemContextValue = {
  id: string;
};

const FormItemContext = createContext<FormItemContextValue>(
  {} as FormItemContextValue
);

const useFormField = () => {
  const fieldContext = useContext(FormFieldContext);
  const itemContext = useContext(FormItemContext);
  const { getFieldState } = useFormContext();

  const formState = useFormState({ name: fieldContext.name });
  const fieldState = getFieldState(fieldContext.name, formState);

  if (!fieldContext) {
    throw new Error("useFormField should be used within a FormField");
  }

  const { id } = itemContext;

  return {
    id,
    name: fieldContext.name,
    formItemId: `${id}-form-item`,
    formLabelId: `${id}-form-item-label`,
    formDescriptionId: `${id}-form-item-description`,
    formErrorMessageId: `${id}-form-item-message`,
    ...fieldState,
  };
};

const Item = forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => {
    const id = useId();

    return (
      <FormItemContext.Provider value={{ id }}>
        <div
          ref={ref}
          className={clx("flex flex-col gap-y-2", className)}
          {...props}
        />
      </FormItemContext.Provider>
    );
  }
);
Item.displayName = "Form.Item";

const Label = forwardRef<
  React.ElementRef<typeof RadixLabel.Root>,
  React.ComponentPropsWithoutRef<typeof RadixLabel.Root> & {
    variant?: "default" | "subtle";
    optional?: boolean;
    tooltip?: ReactNode;
    icon?: ReactNode;
  }
>(
  (
    {
      className,
      optional = false,
      tooltip,
      icon,
      variant = "default",
      ...props
    },
    ref
  ) => {
    const { formLabelId, formItemId } = useFormField();
    const { t } = useTranslation();

    return (
      <div className="flex items-center gap-x-1">
        <LabelComponent
          id={formLabelId}
          ref={ref}
          className={clx(
            {
              "text-ui-fg-subtle": variant === "subtle",
            },
            className
          )}
          htmlFor={formItemId}
          size="small"
          weight={variant === "default" ? "plus" : "regular"}
          {...props}
        />
        {tooltip && (
          <Tooltip content={tooltip}>
            <InformationCircleSolid className="text-ui-fg-muted" />
          </Tooltip>
        )}
        {icon}
        {optional && (
          <Text size="small" leading="compact" className="text-ui-fg-muted">
            ({t("fields.optional")})
          </Text>
        )}
      </div>
    );
  }
);
Label.displayName = "Form.Label";

const Control = forwardRef<
  React.ElementRef<typeof Slot.Root>,
  React.ComponentPropsWithoutRef<typeof Slot.Root>
>(({ ...props }, ref) => {
  const {
    error,
    formItemId,
    formDescriptionId,
    formErrorMessageId,
    formLabelId,
  } = useFormField();

  return (
    <Slot.Root
      ref={ref}
      id={formItemId}
      aria-describedby={
        !error
          ? `${formDescriptionId}`
          : `${formDescriptionId} ${formErrorMessageId}`
      }
      aria-invalid={!!error}
      aria-labelledby={formLabelId}
      {...props}
    />
  );
});
Control.displayName = "Form.Control";

const Hint = forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => {
  const { formDescriptionId } = useFormField();

  return (
    <HintComponent
      ref={ref}
      id={formDescriptionId}
      className={className}
      {...props}
    />
  );
});
Hint.displayName = "Form.Hint";

const ErrorMessage = forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, children, ...props }, ref) => {
  const { error, formErrorMessageId } = useFormField();
  const msg = error ? String(error?.message) : children;

  if (!msg || msg === "undefined") {
    return null;
  }

  return (
    <HintComponent
      ref={ref}
      id={formErrorMessageId}
      className={className}
      variant={error ? "error" : "info"}
      {...props}
    >
      {msg}
    </HintComponent>
  );
});
ErrorMessage.displayName = "Form.ErrorMessage";

const Form = Object.assign(Provider, {
  Item,
  Label,
  Control,
  Hint,
  ErrorMessage,
  Field,
});

export { Form };
