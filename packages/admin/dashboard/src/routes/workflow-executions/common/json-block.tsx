import { Copy, Text } from "@medusajs/ui"

// Outputs can be megabytes, which the page can't lay out.
const MAX_LENGTH = 20_000

export const JsonBlock = ({
  title,
  value,
}: {
  title?: string
  value: unknown
}) => {
  const text =
    typeof value === "string" ? value : (JSON.stringify(value, null, 2) ?? "")

  return (
    <div className="flex min-w-0 flex-col gap-y-1.5">
      {title && (
        <Text size="small" leading="compact" weight="plus">
          {title}
        </Text>
      )}
      <div className="bg-ui-contrast-bg-base relative rounded-md">
        <Copy
          content={text}
          className="text-ui-contrast-fg-secondary absolute end-2 top-2"
        />
        <pre
          dir="ltr"
          tabIndex={0}
          className="text-ui-contrast-fg-primary max-h-80 overflow-auto py-2.5 ps-3 pe-9 font-mono text-xs leading-5 break-words whitespace-pre-wrap"
        >
          {text.length > MAX_LENGTH
            ? `${text.slice(0, MAX_LENGTH)}\n...`
            : text}
        </pre>
      </div>
    </div>
  )
}
