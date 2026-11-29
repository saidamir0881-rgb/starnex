"use client";import { useRouter } from "next/navigation";import { toast } from "sonner";
export function LogoutButton(){const router=useRouter();return <button className="button button-ghost" onClick={async()=>{await fetch("/api/auth/logout",{method:"POST"});toast.success("Hisobdan chiqdingiz");router.push("/");router.refresh()}}>Hisobdan chiqish</button>}
