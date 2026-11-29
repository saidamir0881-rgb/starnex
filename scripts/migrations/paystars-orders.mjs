import dotenv from "dotenv";
import mongoose from "mongoose";

dotenv.config({ path: ".env.local" });
dotenv.config();

async function migrate() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is required");
  await mongoose.connect(uri, { autoIndex: false });
  const db = mongoose.connection.db;
  if (!db) throw new Error("MongoDB database is unavailable");
  const catalog = db.collection("pricings");
  const packages = [
    ...[50, 75, 100, 150, 250, 350, 500, 750, 1000, 2500, 5000, 10000].map(packageValue => ({ productType: "stars", packageValue })),
    ...[3, 6, 12].map(packageValue => ({ productType: "premium", packageValue })),
  ];
  for (const product of packages) await catalog.updateOne({ productType: product.productType, packageValue: product.packageValue }, { $set: { ...product, isActive: true }, $unset: { price: "", cost: "" } }, { upsert: true });
  await catalog.updateMany({}, { $unset: { price: "", cost: "" } });
  await db.collection("orders").updateMany({ currency: { $exists: false } }, { $set: { currency: "UZS" } });
  await db.collection("orders").createIndex({ userId: 1, idempotencyKey: 1 }, { unique: true, name: "userId_1_idempotencyKey_1" });
  const drafts = db.collection("purchasedrafts");
  await drafts.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "expiresAt_1" });
  await drafts.createIndex({ idempotencyKey: 1 }, { unique: true, name: "idempotencyKey_1" });
  await drafts.createIndex({ userId: 1 }, { name: "userId_1" });
  await drafts.createIndex({ state: 1 }, { name: "state_1" });
  console.log("PayStars migration complete: catalog prices cleared and purchase safety indexes created.");
}

migrate().catch(error => {
  console.error(error instanceof Error ? error.message : "PayStars migration failed");
  process.exitCode = 1;
}).finally(async () => { await mongoose.disconnect(); });
