/** Returns black or white text depending on the background accent color */
export function onAccent(hex: string): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return "#000";
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 128 ? "#000000" : "#ffffff";
}
