import { connectDB } from "../src/lib/db";
import { Pricing } from "../src/models";

async function main() {
  await connectDB();
  const packages = [
    ...[50, 75, 100, 150, 250, 350, 500, 750, 1000, 2500, 5000, 10000].map(packageValue => ({ productType: "stars", packageValue, isActive: true })),
    ...[3, 6, 12].map(packageValue => ({ productType: "premium", packageValue, isActive: true })),
  ];
  for (const product of packages) await Pricing.updateOne({ productType: product.productType, packageValue: product.packageValue }, { $set: product, $unset: { price: 1, cost: 1 } }, { upsert: true });
  await Pricing.updateMany({ productType: "premium", packageValue: { $nin: [3, 6, 12] } }, { $set: { isActive: false }, $unset: { price: 1, cost: 1 } });
  console.log("Stars va Premium paketlari saqlandi. Narxlar faqat PayStars quote orqali olinadi.");
  process.exit(0);
}

main().catch(error => { console.error(error instanceof Error ? error.message : "Catalog migration failed"); process.exit(1); });
