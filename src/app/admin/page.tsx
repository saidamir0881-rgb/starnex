import Link from "next/link";
import { connectDB } from "@/lib/db";
import { User, Order } from "@/models";
import { money } from "@/lib/utils";
import { SalesChart } from "@/components/sales-chart";
export const dynamic = "force-dynamic";
export default async function Admin() {
  let users=0, orders=0, revenue=0, today=0;
  let chart:{day:string;value:number}[]=[];
  try {
    await connectDB();
    const now=new Date(); now.setHours(0,0,0,0);
    const start=new Date(now); start.setDate(start.getDate()-6);
    [users,orders,today]=await Promise.all([User.countDocuments(),Order.countDocuments(),Order.countDocuments({createdAt:{$gte:now}})]);
    const [sales,daily]=await Promise.all([
      Order.aggregate([{$match:{status:"succeeded"}},{$group:{_id:null,total:{$sum:"$price"}}}]),
      Order.aggregate([{$match:{createdAt:{$gte:start},status:"succeeded"}},{$group:{_id:{$dateToString:{format:"%Y-%m-%d",date:"$createdAt"}},total:{$sum:"$price"}}}])
    ]);
    revenue=sales[0]?.total||0;
    const values=new Map<string,number>(daily.map((d:{_id:string;total:number})=>[d._id,d.total]));
    chart=Array.from({length:7},(_,i)=>{const day=new Date(start);day.setDate(day.getDate()+i);return{day:new Intl.DateTimeFormat("uz-UZ",{weekday:"short"}).format(day),value:values.get(day.toISOString().slice(0,10))||0}});
  } catch {}
  return <><h1>Admin boshqaruv</h1><p className="dash-sub">STARNEX platformasining umumiy ko‘rinishi.</p><div className="stat-grid">{[["Foydalanuvchilar",users],["Jami buyurtmalar",orders],["Bugungi buyurtmalar",today],["Jami savdo",money(revenue)]].map(([label,value])=><div className="stat-card" key={String(label)}><div className="stat-label">{label}</div><div className="stat-value">{value}</div></div>)}</div><div className="table-card"><div className="table-head"><h3>Oxirgi 7 kun — muvaffaqiyatli savdo</h3></div><div style={{padding:"12px 14px"}}><SalesChart data={chart} label="So‘m"/></div></div><div className="callout">Provider xarajatlari va sof foyda providerlar ulangach ko‘rsatiladi.</div><div className="info-grid">{[["Foydalanuvchilar","/admin/users"],["Buyurtmalar","/admin/orders"],["Narxlarni boshqarish","/admin/pricing"]].map(([label,href])=><Link className="info-box" href={href} key={href}><h3>{label}</h3><p>Boshqaruv sahifasini ochish →</p></Link>)}</div></>;
}
