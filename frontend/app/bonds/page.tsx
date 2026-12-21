import type { Metadata } from "next";
import { BondWorkspace } from "@/components/bonds/BondWorkspace";

export const metadata: Metadata = { title: "Tokenized Bonds" };
export default function BondsPage() {
  return <BondWorkspace />;
}
