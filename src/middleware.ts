import {NextRequest,NextResponse} from "next/server";
const storeRoutes = new Set(["/", "/stars", "/premium", "/balance", "/orders"]);
export function middleware(request:NextRequest){if(!storeRoutes.has(request.nextUrl.pathname))return NextResponse.redirect(new URL("/",request.url));return NextResponse.next()}
export const config={matcher:["/((?!api|_next/static|_next/image|favicon.ico).*)"]};
