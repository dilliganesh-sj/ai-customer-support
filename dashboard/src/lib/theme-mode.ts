import { useEffect, useState } from "react"

function readMode(): "light" | "dark" {
  const cls = document.documentElement.classList
  if (cls.contains("dark")) return "dark"
  if (cls.contains("light")) return "light"
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
}

/** Resolved "dark" | "light", reacting to the theme toggle (D key) and system changes. */
export function useThemeMode() {
  const [mode, setMode] = useState<"light" | "dark">(readMode)

  useEffect(() => {
    const el = document.documentElement
    const update = () => setMode(readMode())
    update()
    const observer = new MutationObserver(update)
    observer.observe(el, { attributes: true, attributeFilter: ["class"] })
    return () => observer.disconnect()
  }, [])

  return mode
}