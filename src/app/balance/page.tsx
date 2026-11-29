import type { Metadata } from "next";
import { Storefront } from "@/components/storefront";
export const metadata: Metadata = { title: "Balans" };
export const dynamic = "force-dynamic";
export default function Balance() { return <Storefront view="balance"/>; }
