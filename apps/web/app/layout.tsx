import "./globals.css";

export const metadata = {
  title: "HARBR — quantum-safe trade finance",
  description: "Sealed trade documents, ML-DSA-signed obligations and an on-chain collateral limit on QoreChain (testnet).",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
