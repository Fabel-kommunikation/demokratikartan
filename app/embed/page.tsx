import type { Metadata } from "next";
import { Dashboard } from "@/components/Dashboard";

export const metadata: Metadata = { title: "Demokratikartan (inbäddad)", robots: { index: false } };

export default function EmbedPage() {
  return <Dashboard embed />;
}
