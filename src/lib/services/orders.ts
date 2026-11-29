import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { Order, Pricing, Transaction, User } from "@/models";
export async function createOrder(userId: string, input: { productType: "stars" | "premium"; packageValue: number; telegramUsername: string; idempotencyKey: string }) {
  await connectDB();
  const prior = await Order.findOne({ userId, idempotencyKey: input.idempotencyKey });
  if (prior) return prior;
  const price = await Pricing.findOne({ productType: input.productType, packageValue: input.packageValue, isActive: true }).lean<any>();
  if (!price) throw new Error("Bu mahsulot hozir mavjud emas");
  const session = await mongoose.startSession();
  try {
    let order: unknown;
    await session.withTransaction(async () => {
      const user = await User.findOneAndUpdate({ _id: userId, isBlocked: false, balance: { $gte: price.price } }, { $inc: { balance: -price.price, ...(input.productType === "stars" ? { totalStarsPurchased: input.packageValue } : {}) } }, { new: true, session });
      if (!user) throw new Error("Balans yetarli emas yoki hisob faol emas");
      const [created] = await Order.create([{ userId, productType: input.productType, packageValue: input.packageValue, starsAmount: input.productType === "stars" ? input.packageValue : undefined, premiumDuration: input.productType === "premium" ? input.packageValue : undefined, telegramUsername: input.telegramUsername, price: price.price, status: "pending", provider: "manual", idempotencyKey: input.idempotencyKey }], { session });
      await Transaction.create([{ userId, type: "purchase", amount: -price.price, description: `${input.productType === "stars" ? "Telegram Stars" : "Telegram Premium"} xaridi`, referenceId: String(created._id) }], { session });
      order = created;
    });
    return order;
  } finally { await session.endSession(); }
}
