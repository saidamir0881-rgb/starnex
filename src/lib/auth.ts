import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { connectDB } from "@/lib/db";
import { User } from "@/models";
const cookieName = "starnex_session";
const secret = () => new TextEncoder().encode(process.env.AUTH_SECRET || (process.env.NODE_ENV !== "production" ? "development-only-secret-change-me-32-chars" : ""));
export async function createSession(userId: string) {
  if (!process.env.AUTH_SECRET && process.env.NODE_ENV === "production") throw new Error("AUTH_SECRET sozlanmagan");
  const token = await new SignJWT({ sub: userId }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("7d").sign(secret());
  (await cookies()).set(cookieName, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 7 });
}
export async function clearSession() { (await cookies()).delete(cookieName); }
export type SessionUser = { _id: string; name: string; username: string; email: string; phone?: string; balance: number; role: "user" | "admin"; totalStarsPurchased: number; isBlocked: boolean; isGuest: boolean };
export async function currentUser(): Promise<SessionUser | null> {
  const token = (await cookies()).get(cookieName)?.value;
  if (!token) return null;
  try { const { payload } = await jwtVerify(token, secret()); await connectDB(); const user = await User.findById(payload.sub).select("name username email phone balance role isBlocked totalStarsPurchased isGuest").lean<any>(); return user && !user.isBlocked ? { _id:String(user._id), name:user.name, username:user.username, email:user.email, phone:user.phone || undefined, balance:user.balance, role:user.role, totalStarsPurchased:user.totalStarsPurchased, isBlocked:user.isBlocked, isGuest:Boolean(user.isGuest) } as SessionUser : null; } catch { return null; }
}
export async function requireUser() { const user = await currentUser(); if (!user) throw new Error("Ruxsat yo‘q"); return user; }
export async function requireAdmin() { const user = await requireUser(); if (user.role !== "admin") throw new Error("Admin ruxsati kerak"); return user; }
