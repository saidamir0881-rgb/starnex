import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { Order, Pricing, Transaction, User } from "@/models";
export async function createOrder(userId: string, input: { productType: "stars"; packageValue: number; telegramUsername: string; idempotencyKey: string }) {
  await connectDB();
  const prior = await Order.findOne({ userId, idempotencyKey: input.idempotencyKey });
  if (prior) return prior;
  const price = await Pricing.findOne({ productType: input.productType, packageValue: input.packageValue, isActive: true }).lean<any>();
  if (!price) throw new Error("Bu mahsulot hozir mavjud emas");
  const session = await mongoose.startSession();
  try {
    let order: unknown;
    await session.withTransaction(async () => {
      const user = await User.findOneAndUpdate({ _id: userId, isBlocked: false, balance: { $gte: price.price } }, { $inc: { balance: -price.price, totalStarsPurchased: input.packageValue } }, { new: true, session });
      if (!user) throw new Error("Balans yetarli emas yoki hisob faol emas");
      const [created] = await Order.create([{ userId, productType: "stars", packageValue: input.packageValue, starsAmount: input.packageValue, telegramUsername: input.telegramUsername, price: price.price, status: "pending", provider: "manual", idempotencyKey: input.idempotencyKey }], { session });
      await Transaction.create([{ userId, type: "purchase", amount: -price.price, description: "Telegram Stars xaridi", referenceId: String(created._id) }], { session });
      order = created;
    });
    return order;
  } finally { await session.endSession(); }
}
