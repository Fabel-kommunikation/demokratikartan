import type { Metadata } from "next";
import "leaflet/dist/leaflet.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Demokratikartan",
  description: "Lokal demokrati och socioekonomiska förutsättningar per område (RegSO), med öppna data från SCB och partner.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="sv">
      <body>{children}</body>
    </html>
  );
}
