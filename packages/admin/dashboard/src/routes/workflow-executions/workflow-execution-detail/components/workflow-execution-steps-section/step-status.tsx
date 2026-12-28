import { Text, clx } from "@medusajs/ui"

export const StepStatusLabel = ({
  label,
  background,
}: {
  label: string
  background: string
}) => (
  <span className="flex items-center gap-x-1.5">
    <span className={clx("size-2 shrink-0 rounded-xs", background)} />
    <Text
      as="span"
      size="xsmall"
      leading="compact"
      weight="plus"
      className="text-ui-fg-subtle text-nowrap"
    >
      {label}
    </Text>
  </span>
)
