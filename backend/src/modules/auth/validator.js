import { z } from "zod";
export const id = z
  .string()
  .regex(/^[1-9]\d{0,19}$/)
  .refine((v) => BigInt(v) <= 18446744073709551615n);
const email = z.string().trim().toLowerCase().email().max(254);
const displayName = z.string().trim().min(1).max(100);
export const password = z
  .string()
  .min(12)
  .refine((s) => Buffer.byteLength(s) <= 72);
export const login = z.strictObject({ email, password });
export const register = login.extend({ displayName });
export const forgot = z.strictObject({ email });
export const reset = z.strictObject({
  token: z.string().regex(/^[a-f0-9]{64}$/),
  password,
});
export const change = z.strictObject({ currentPassword: password, password });
export const profile = z.strictObject({
  displayName,
  version: z.number().int().positive(),
});
export const empty = z.strictObject({});
export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
export function requireValue(
  condition,
  status = 401,
  code = "UNAUTHORIZED",
  message = "Phiên hoặc thông tin đăng nhập không hợp lệ",
) {
  if (!condition) throw new ApiError(status, code, message);
}
