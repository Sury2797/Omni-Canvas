import palette from "./Air.palette.json";
export const product = "OmniCanvas";
export type Theme = keyof typeof palette;
export function air(theme?: string) {
  return theme === "dark" ? palette.dark : palette.light;
}

// Materialize both scopes on the server, including first paint on guest routes.
export function colorRules() {
  const rules = (selector: string, theme: Theme) =>
    selector +
    "{color-scheme:" +
    theme +
    ";" +
    Object.entries(air(theme))
      .map(
        ([key, value]) =>
          "--" +
          key.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()) +
          ":" +
          value,
      )
      .join(";") +
    "}";
  return (
    rules(":root,[data-theme=light]", "light") +
    rules("[data-theme=dark]", "dark") +
    "@media(prefers-color-scheme:dark){" +
    rules(":root:not([data-theme])", "dark") +
    "}"
  );
}

export function rgbBytes(hex: string): [number, number, number] {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}
