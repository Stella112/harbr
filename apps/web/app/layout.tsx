import "./globals.css";
import { THEME_SCRIPT } from "./theme-script";

export const metadata = {
  title: "HARBR — quantum-safe trade finance",
  description: "Sealed trade documents, ML-DSA-signed obligations and an on-chain collateral limit on QoreChain (testnet).",
};

const FONTS = "https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=Inter:wght@400;500;600;700&display=swap";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* sets data-theme (light cream / dark) before first paint */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href={FONTS} />
      </head>
      <body>{children}</body>
    </html>
  );
}
