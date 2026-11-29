"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X, ArrowUpRight } from "lucide-react";
import { useState } from "react";
import { Brand } from "@/components/brand";
const links = [["Stars", "/stars"], ["Premium", "/premium"], ["Biz haqimizda", "/about"], ["Yordam", "/faq"]];
export function SiteHeader() { const [open, setOpen] = useState(false); const path = usePathname(); return <header className="site-header"><div className="header-inner"><Brand/><nav className={open ? "nav open" : "nav"}>{links.map(([label, href]) => <Link className={path === href ? "nav-link active" : "nav-link"} href={href} key={href} onClick={() => setOpen(false)}>{label}</Link>)}</nav><div className="header-actions"><Link href="/stars" className="button button-small">Stars olish <ArrowUpRight size={15}/></Link></div><button aria-label="Menyuni ochish" className="mobile-menu" onClick={() => setOpen(!open)}>{open ? <X/> : <Menu/>}</button></div></header>; }
