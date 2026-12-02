export function timeAgo(value: string) {
  const seconds = Math.round((Date.now() - new Date(value).getTime()) / 1000)
  if (Number.isNaN(seconds) || seconds < 0) return ""
  if (seconds < 60) return "just now"
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.round(hours / 24)
  if (days < 7) return `${days}d ago`
  return new Date(value).toLocaleDateString()
}

export function formatShortDate(value: string) {
  return new Date(value).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

export function initialsOf(name: string) {
  const local = name.split("@")[0] ?? ""
  const parts = local.replace(/[._-]+/g, " ").trim().split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0][0] ?? "") + (parts[1][0] ?? "")
  return (local[0] ?? "?").toUpperCase()
}