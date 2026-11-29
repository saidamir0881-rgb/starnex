import { NextResponse } from "next/server";import { connectDB } from "@/lib/db";import { Pricing } from "@/models";
export async function GET(){try{await connectDB();return NextResponse.json({products:await Pricing.find({isActive:true}).sort({productType:1,packageValue:1}).lean<any>()})}catch{return NextResponse.json({error:"Narxlarni olib bo‘lmadi"},{status:503})}}
