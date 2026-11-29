"use client";
import { useRouter } from "next/navigation";
export function BuyButton({productType,packageValue}:{productType:"stars"|"premium";packageValue:number}) {const router=useRouter();return <button className="button" onClick={()=>router.push(`/checkout?type=${productType}&value=${packageValue}`)}>Xarid qilish</button>}
