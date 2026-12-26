const choices = ["system", "light", "dark", "midnight", "oled", "violet"] as const;
export type Appearance = typeof choices[number];
const key = "codeforge.appearance";
export function preference(): Appearance {
  try {
    const choice = localStorage.getItem(key);
    if (choices.some(value => value === choice)) return choice as Appearance;
  } catch { /* Browser storage is optional. */ }
  return "system";
}

function renderTheme(value: Appearance) {
  const root = document.documentElement;
  root.dataset.palette = value;
  if (value === "system") delete root.dataset.theme;
  else root.dataset.theme = value === "light" ? "light" : "dark";
}

export function setAppearance(value: Appearance) {
  renderTheme(value);
  try { localStorage.setItem(key, value); } catch { /* Keep this tab's preference. */ }
}

export function initializeTheme() {
  renderTheme(preference());
  window.addEventListener("storage", event => {
    if (event.key === key || event.key === null) renderTheme(preference());
  });
}
