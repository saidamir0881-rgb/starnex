import { redirect } from "next/navigation";import { currentUser } from "@/lib/auth";import { DashboardNav } from "@/components/dashboard-nav";
export default async function Layout({children}:{children:React.ReactNode}){const user=await currentUser();if(!user)redirect("/login");return <div className="dashboard-shell"><DashboardNav/><section className="dash-content">{children}</section></div>}
