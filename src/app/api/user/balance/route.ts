import { NextResponse } from "next/server";import { requireUser } from "@/lib/auth";
export async function GET(){try{const user=await requireUser();return NextResponse.json({balance:user.balance})}catch{return NextResponse.json({error:"Ruxsat yo‘q"},{status:401})}}
