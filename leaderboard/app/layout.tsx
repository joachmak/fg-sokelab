import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Søkelab – leaderboard",
  description: "Resultater på det skjulte testsettet",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="no">
      <body>{children}</body>
    </html>
  );
}
