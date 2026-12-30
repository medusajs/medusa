import { clx } from "@medusajs/ui"

type SegmentedProps<T extends string> = {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
}

export const Segmented = <T extends string>({
  label,
  value,
  options,
  onChange,
}: SegmentedProps<T>) => (
  <div
    role="group"
    aria-label={label}
    className="bg-ui-bg-disabled flex w-fit rounded-md p-px"
  >
    {options.map((option) => (
      <button
        key={option.value}
        type="button"
        aria-pressed={option.value === value}
        onClick={() => onChange(option.value)}
        className={clx(
          "txt-compact-small-plus transition-fg focus-visible:shadow-borders-focus rounded-[5px] px-2.5 py-1 text-nowrap outline-none",
          option.value === value
            ? "bg-ui-bg-base text-ui-fg-base shadow-borders-base"
            : "text-ui-fg-subtle hover:text-ui-fg-base"
        )}
      >
        {option.label}
      </button>
    ))}
  </div>
)
