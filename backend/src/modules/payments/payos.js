import { PayOS } from "@payos/node";
import { z } from "zod";
import { requireValue as check } from "../auth/validator.js";
const config = z.object({
  PAYOS_CLIENT_ID: z.string().min(1),
  PAYOS_API_KEY: z.string().min(1),
  PAYOS_CHECKSUM_KEY: z.string().min(1),
  PAYOS_RETURN_URL: z.url({ protocol: /^https$/ }),
  PAYOS_CANCEL_URL: z.url({ protocol: /^https$/ }),
  PAYOS_WEBHOOK_STORAGE_KEY: z.string().regex(/^[0-9a-f]{64}$/i),
});
export function payos(env, client) {
  if (env.PAYMENT_PAYOS !== "true") return null;
  const cfg = config.safeParse(env);
  if (!cfg.success) return null;
  const c = cfg.data;
  const sdk =
    client ??
    new PayOS({
      clientId: c.PAYOS_CLIENT_ID,
      apiKey: c.PAYOS_API_KEY,
      checksumKey: c.PAYOS_CHECKSUM_KEY,
      timeout: 8000,
      maxRetries: 0,
    });
  function normalize(data, code) {
    check(
      data.orderCode === code && data.id && Array.isArray(data.transactions),
      502,
      "INVALID_RESPONSE",
      "Phản hồi payOS không khớp",
    );
    return {
      orderCode: code,
      linkId: data.id,
      status: data.status,
      amount: data.amount,
      amountPaid: data.amountPaid,
      transactions: data.transactions.map((t) => ({
        reference: t.reference,
        amount: t.amount,
        transactionDateTime: t.transactionDateTime,
      })),
    };
  }
  return {
    getCapabilities: () => ({ qr: true, refund: false }),
    async createPayment({ orderCode, amount, expiresAt }) {
      const result = await sdk.paymentRequests.create({
        orderCode,
        amount,
        description: description(orderCode),
        cancelUrl: c.PAYOS_CANCEL_URL,
        returnUrl: c.PAYOS_RETURN_URL,
        expiredAt: Math.floor(expiresAt.getTime() / 1000),
      });
      check(
        result.orderCode === orderCode &&
          result.amount === amount &&
          result.currency === "VND" &&
          result.status === "PENDING" &&
          result.paymentLinkId &&
          result.qrCode &&
          /^https:\/\//.test(result.checkoutUrl),
        502,
        "INVALID_RESPONSE",
        "Dữ liệu liên kết không hợp lệ",
      );
      return {
        linkId: result.paymentLinkId,
        qr: result.qrCode,
        url: result.checkoutUrl,
        status: "PENDING",
      };
    },
    async getPaymentStatus(code) {
      return normalize(await sdk.paymentRequests.get(code), code);
    },
    async cancelPayment(code, reason) {
      return normalize(await sdk.paymentRequests.cancel(code, reason), code);
    },
    async verifyWebhook(body) {
      try {
        return await sdk.webhooks.verify(body);
      } catch {
        check(
          false,
          400,
          "INVALID_SIGNATURE",
          "Chữ ký hoặc dữ liệu không hợp lệ",
        );
      }
    },
  };
}
export const description = (code) => "AC" + String(code).slice(-7);
export function configured(provider) {
  check(provider, 503, "PAYOS_UNAVAILABLE", "Chưa cấu hình payOS");
  return provider;
}
