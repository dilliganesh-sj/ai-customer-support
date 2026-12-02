// Chart colors for light/dark. Series blue validated against both surfaces
// (categorical slot 1 + sequential blue from the dataviz method).
export type ChartTheme = {
  blue: string
  blueWash: string
  surface: string
  grid: string
  axis: string
  tick: string
}

export const chartThemes: Record<"light" | "dark", ChartTheme> = {
  light: {
    blue: "#257de0",
    blueWash: "rgba(37, 125, 224, 0.12)",
    surface: "#ffffff",
    grid: "#e7e7e7",
    axis: "#c2c2c2",
    tick: "#666666",
  },
  dark: {
    blue: "#338ced",
    blueWash: "rgba(51, 140, 237, 0.16)",
    surface: "#191919",
    grid: "#303030",
    axis: "#474747",
    tick: "#9c9c9c",
  },
}

// Small status swatches used next to labels (identity dots). Status colors are
// "fixed, never themed" and always ship beside a label, never color alone.
export const statusSwatch: Record<string, string> = {
  open: "#257de0",
  processing: "#257de0",
  answered: "#0aac23",
  processed: "#0aac23",
  pending: "#fbb315",
  escalated: "#dc3c3d",
  failed: "#dc3c3d",
  skipped: "#94a3b8",
  closed: "#94a3b8",
}