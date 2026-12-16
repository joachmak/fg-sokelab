import type { Metadata } from "next";
import "./globals.css";
import Snowflakes from "./Snowflakes";

export const metadata: Metadata = {
  title: "Søkelab – leaderboard",
  description: "Resultater på det skjulte testsettet",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="no">
      <body>
        <Snowflakes />
        {children}
      </body>
    </html>
  );
}
