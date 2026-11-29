import type {Metadata} from "next";import "./globals.css";import "./storefront.css";import "./paystars.css";import {Providers} from "@/components/providers";
export const metadata:Metadata={title:"STARNEX — Telegram Stars va Premium",description:"Telegram Stars va Premium xaridlarini PayStars orqali bajaring."};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="uz"><body><Providers>{children}</Providers></body></html>}
