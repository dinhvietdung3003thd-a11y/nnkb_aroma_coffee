import { PayOS } from "@payos/node";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { payos, configured } from "../src/modules/payments/payos.js";
const key = randomBytes(32).toString("hex");
const env = {
  PAYMENT_PAYOS: "true",
  PAYOS_CLIENT_ID: "test-only",
  PAYOS_API_KEY: "test-only",
  PAYOS_CHECKSUM_KEY: key,
  PAYOS_RETURN_URL: "https://example.test/return",
  PAYOS_CANCEL_URL: "https://example.test/cancel",
  PAYOS_WEBHOOK_STORAGE_KEY: key,
};
const sdk = new PayOS({
  clientId: env.PAYOS_CLIENT_ID,
  apiKey: env.PAYOS_API_KEY,
  checksumKey: key,
});
const data = {
  orderCode: 123456789,
  amount: 120000,
  description: "AC3456789",
  accountNumber: "test",
  reference: "QA",
  transactionDateTime: "2026-12-01 10:00:00",
  currency: "VND",
  paymentLinkId: "test",
  code: "00",
  desc: "success",
};
const signature = await sdk.crypto.createSignatureFromObj(data, key);
const provider = payos(env);
assert.throws(() => configured(payos({})), { status: 503 });
assert.equal(
  (await provider.verifyWebhook({ data, signature })).amount,
  120000,
);
await assert.rejects(
  provider.verifyWebhook({ data: { ...data, amount: 1 }, signature }),
  { status: 400 },
);
const status = {
  id: "test",
  orderCode: data.orderCode,
  status: "PENDING",
  amount: data.amount,
  amountPaid: 0,
  transactions: [],
};
const mock = payos(env, {
  paymentRequests: {
    create: async (input) => {
      assert.equal(input.amount, 120000);
      assert.equal(input.description, data.description);
      return {
        ...data,
        checkoutUrl: "https://example.test",
        qrCode: "test-only",
        status: "PENDING",
      };
    },
    get: async () => status,
    cancel: async () => ({ ...status, status: "CANCELLED" }),
  },
});
assert.equal(
  (await mock.createPayment({ ...data, expiresAt: new Date() })).linkId,
  "test",
);
assert.equal((await mock.getPaymentStatus(data.orderCode)).status, "PENDING");
assert.equal(
  (await mock.cancelPayment(data.orderCode, "test")).status,
  "CANCELLED",
);
console.log(
  "SDK signed contract, tamper, config, create/status/cancel passed offline",
);
