import type { Metadata } from "next";
import { Storefront } from "@/components/storefront";
export const metadata: Metadata = { title: "Buyurtmalar" };
export const dynamic = "force-dynamic";
export default function Orders() { return <Storefront view="orders"/>; }
