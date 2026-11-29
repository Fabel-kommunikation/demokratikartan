import type { Metadata } from "next";
import { AdminTable } from "@/components/AdminTable";

export const metadata: Metadata = {
  title: "Demokratikartan: datastatus",
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return <AdminTable />;
}
