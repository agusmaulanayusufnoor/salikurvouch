const TEMPLATE_PRICE_COLORS: Record<number, string> = {
  3000: "#20a8d8",
  5000: "#f86c6b",
  10000: "#e83e8c",
  15000: "#6f42c1",
  25000: "#4dbd74",
  50000: "#f8cb00",
};

export function getPriceBadgeColor(
  price: number,
  customColor?: string | null
): string {
  const normalizedCustom = customColor?.trim();
  const isDefaultColor =
    !normalizedCustom || normalizedCustom.toLowerCase() === "#20a8d8";

  if (TEMPLATE_PRICE_COLORS[price] && isDefaultColor) {
    return TEMPLATE_PRICE_COLORS[price];
  }

  if (
    normalizedCustom &&
    /^#[0-9a-fA-F]{6}$/.test(normalizedCustom) &&
    normalizedCustom.toUpperCase() !== "#FFFFFF"
  ) {
    return normalizedCustom;
  }

  if (price <= 3000) return "#20a8d8";
  if (price <= 5000) return "#f86c6b";
  if (price <= 10000) return "#e83e8c";
  if (price <= 15000) return "#6f42c1";
  if (price <= 25000) return "#4dbd74";
  return "#f8cb00";
}

export function formatPrintUptimeLabel(
  limitUptime?: string | null,
  fallbackLabel?: string
): string {
  const raw = (limitUptime ?? "").trim().toLowerCase();
  const exactMap: Record<string, string> = {
    "1h": "1 Jam",
    "3h": "3 Jam",
    "6h": "6 Jam",
    "1d": "1 Hari",
    "2d": "2 Hari",
    "3d": "3 Hari",
    "7d": "1 Minggu",
    "10d": "10 Hari",
    "14d": "2 Minggu",
    "30d": "1 Bulan",
    "60d": "2 Bulan",
  };
  if (exactMap[raw]) return exactMap[raw];
  return fallbackLabel || (raw ? raw.toUpperCase() : "Unlimited");
}
