import "./globals.css";

export const metadata = {
  title: "HARBR — quantum-safe trade finance",
  description: "Sealed trade documents, ML-DSA-signed obligations and an on-chain collateral limit on QoreChain (testnet).",
};

const FONTS =
  "https://fonts.googleapis.com/css2?family=Funnel+Display:wght@500;600;700;800&family=IBM+Plex+Mono:wght@400;500;600&family=Inter:wght@400;500;600&display=swap";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href={FONTS} />
      </head>
      <body>{children}</body>
    </html>
  );
}
