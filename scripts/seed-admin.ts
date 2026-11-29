import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config();
import bcrypt from "bcryptjs";
import { connectDB } from "../src/lib/db";
import { User, Pricing } from "../src/models";

async function main() {
  await connectDB();
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) throw new Error("ADMIN_EMAIL va ADMIN_PASSWORD sozlang");
  if (password.length < 12) throw new Error("ADMIN_PASSWORD kamida 12 belgidan iborat bo‘lsin");
  const admin = await User.findOneAndUpdate({ email: email.toLowerCase() }, { $set: { name: "STARNEX Admin", email: email.toLowerCase(), username: `admin_${email.split("@")[0]}`.slice(0, 32), role: "admin", isBlocked: false, passwordHash: await bcrypt.hash(password, 12) } }, { upsert: true, new: true, setDefaultsOnInsert: true });
  const packages = [...[50, 75, 100, 150, 250, 350, 500, 750, 1000, 2500, 5000, 10000].map(packageValue => ({ productType: "stars", packageValue, isActive: true })), ...[3, 6, 12].map(packageValue => ({ productType: "premium", packageValue, isActive: true }))];
  for (const product of packages) await Pricing.updateOne({ productType: product.productType, packageValue: product.packageValue }, { $set: product, $unset: { price: 1, cost: 1 } }, { upsert: true });
  console.log(`Admin tayyor: ${admin.email}. Katalogda local narx saqlanmaydi.`);
  process.exit(0);
}

main().catch(error => { console.error(error instanceof Error ? error.message : "Admin setup failed"); process.exit(1); });
