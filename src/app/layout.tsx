import type {Metadata} from "next";import "./globals.css";import "./storefront.css";import {Providers} from "@/components/providers";
export const metadata:Metadata={title:"STARNEX — Telegram Stars",description:"Telegram Stars paketlarini oson xarid qiling."};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="uz"><body><Providers>{children}</Providers></body></html>}
