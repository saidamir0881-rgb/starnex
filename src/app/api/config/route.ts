import {NextResponse} from "next/server";import {payStars} from "@/lib/providers/paystars/service";
export async function GET(){return NextResponse.json({paystarsConfigured:payStars.configured},{headers:{"Cache-Control":"no-store"}})}
