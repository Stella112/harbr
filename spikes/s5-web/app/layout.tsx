export const metadata = { title: "HARBR S5 spike" };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (<html lang="en"><body style={{ fontFamily: "monospace", padding: 24 }}>{children}</body></html>);
}
