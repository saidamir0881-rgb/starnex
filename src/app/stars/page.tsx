import type { Metadata } from "next";
import { Storefront } from "@/components/storefront";
export const metadata: Metadata = { title: "Telegram Stars" };
export const dynamic = "force-dynamic";
export default function Stars() { return <Storefront view="stars"/>; }
