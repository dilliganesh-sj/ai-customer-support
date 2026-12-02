import * as React from "react"
import { cn } from "cn"

type Side = "top" | "bottom" | "left" | "right"

const SIDE_CLASSES: Record<Side, string> = {
  top: "bottom-full left-1/2 mb-1.5 -translate-x-1/2",
  bottom: "top-full left-1/2 mt-1.5 -translate-x-1/2",
  left: "right-full top-1/2 mr-1.5 -translate-y-1/2",
  right: "left-full top-1/2 ml-1.5 -translate-y-1/2",
}

/**
 * Lightweight hover/focus tooltip. Wraps any element (usually a Button) in a
 * relative inline-flex container and reveals `label` on hover or keyboard
 * focus. No external dependencies.
 */
export function Tooltip({
  label,
  side = "bottom",
  className,
  children,
}: {
  label: string
  side?: Side
  className?: string
  children: React.ReactNode
}) {
  const [open, setOpen] = React.useState(false)

  return (
    <span
      className={cn("relative inline-flex", className)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {children}
      <span
        role="tooltip"
        className={cn(
          "pointer-events-none absolute z-50 max-w-56 truncate rounded-md border border-border bg-popover px-2 py-1 text-xs font-medium whitespace-nowrap text-popover-foreground shadow-lg transition-opacity duration-150",
          SIDE_CLASSES[side],
          open ? "opacity-100" : "opacity-0"
        )}
      >
        {label}
      </span>
    </span>
  )
}