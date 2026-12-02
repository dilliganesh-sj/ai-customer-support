import { AlertTriangle, Check, CircleDot, Clock } from "lucide-react"
import { cn } from "cn"

function colors(status: string) {
  switch (status) {
    case "open":
      return "border-blue-500/20 bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300"
    case "answered":
    case "processed":
      return "border-emerald-500/20 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
    case "escalated":
    case "failed":
      return "border-red-500/20 bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300"
    case "pending":
      return "border-amber-500/20 bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
    case "closed":
      return "border-slate-300 bg-slate-50 text-slate-600 dark:border-slate-600/60 dark:bg-slate-500/10 dark:text-slate-300"
    case "processing":
      return "border-blue-500/30 bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300"
    case "skipped":
      return "border-slate-300 bg-slate-50 text-slate-500 dark:border-slate-600/60 dark:bg-slate-500/15 dark:text-slate-300"
    default:
      return "border-border bg-muted text-foreground"
  }
}

function iconFor(status: string) {
  switch (status) {
    case "open":
    case "processing":
      return <CircleDot className="h-3 w-3" aria-hidden />
    case "answered":
    case "processed":
    case "closed":
      return <Check className="h-3 w-3" aria-hidden />
    case "escalated":
    case "failed":
      return <AlertTriangle className="h-3 w-3" aria-hidden />
    case "skipped":
    case "pending":
      return <Clock className="h-3 w-3" aria-hidden />
    default:
      return null
  }
}

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-5 w-fit items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap capitalize",
        colors(status),
        className
      )}
    >
      {iconFor(status)}
      {status}
    </span>
  )
}