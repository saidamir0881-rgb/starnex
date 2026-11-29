import test from "node:test";
import assert from "node:assert/strict";
import { usernameSchema,orderSchema,paymentSchema } from "../src/lib/validation.ts";

test("Telegram username accepts optional @ and normalizes it",()=>{
  assert.equal(usernameSchema.parse("@starnex_user"),"starnex_user");
});
test("Telegram username rejects short or unsafe values",()=>{
  assert.equal(usernameSchema.safeParse("@abc").success,false);
  assert.equal(usernameSchema.safeParse("@invalid-name").success,false);
});
test("order input requires an allowed product and idempotency key",()=>{
  const input={productType:"stars",packageValue:100,telegramUsername:"sample_user",idempotencyKey:"idempotency-key-123"};
  assert.equal(orderSchema.safeParse(input).success,true);
  assert.equal(orderSchema.safeParse({...input,packageValue:-1}).success,false);
  assert.equal(orderSchema.safeParse({...input,idempotencyKey:"short"}).success,false);
});
test("payment amounts are bounded whole UZS integers",()=>{
  assert.equal(paymentSchema.safeParse({amount:50000}).success,true);
  assert.equal(paymentSchema.safeParse({amount:1.25}).success,false);
  assert.equal(paymentSchema.safeParse({amount:999}).success,false);
});
