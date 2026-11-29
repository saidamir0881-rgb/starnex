import type { Metadata } from "next";
import { Storefront } from "@/components/storefront";
export const metadata: Metadata = { title: "Telegram Premium" };
export const dynamic = "force-dynamic";
export default function Premium() { return <Storefront view="premium"/>; }
