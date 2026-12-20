import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./style.css";
import "./identity.css";
import "./air.css";
import { IconSymbols } from "../components/IconSymbols";
import { product, colorRules } from "../lib/air";
export const metadata = {
  title: product,
  applicationName: product,
  appleWebApp: { title: product },
  openGraph: {
    title: product,
    description: "A workspace for connected tools.",
  },
  description: "A workspace for connected tools.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <style>{colorRules()}</style>
      </head>
      <body>
        <IconSymbols />
        {children}
      </body>
    </html>
  );
}
