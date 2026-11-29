import {NextResponse} from "next/server";import {hasHamyonCredentials,isHamyonConfigured} from "@/lib/services/hamyon";
export async function GET(){return NextResponse.json({paymentProvider:isHamyonConfigured()?"hamyon":"setup_required",hamyonCredentialsPresent:hasHamyonCredentials()})}
