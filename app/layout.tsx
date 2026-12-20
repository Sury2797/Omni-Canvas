import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./style.css";
import "./identity.css";
export const metadata = {
  title: "OMNI Canvas",
  description: "A workspace for connected tools.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

