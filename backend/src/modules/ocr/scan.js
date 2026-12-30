import { createConnection } from "node:net";
import { requireValue as check, ApiError } from "../auth/validator.js";
export async function inspect(buffer) {
  const type =
    buffer.subarray(0, 5).toString() === "%PDF-"
      ? "application/pdf"
      : buffer.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
        ? "image/png"
        : buffer.subarray(0, 3).toString("hex") === "ffd8ff"
          ? "image/jpeg"
          : null;
  check(type, 422, "INVALID_TYPE", "Chỉ nhận JPEG, PNG hoặc PDF");
  check(
    buffer.length <= Number(process.env.OCR_MAX_MB || 10) * 1048576,
    413,
    "FILE_SIZE",
    "Tệp quá lớn",
  );
  const host = process.env.CLAMD_HOST;
  if (!host && ["development", "test"].includes(process.env.NODE_ENV))
    return type;
  check(host, 503, "SCAN_REQUIRED", "Chưa cấu hình quét tệp");
  const reply = await new Promise((resolve, reject) => {
    const socket = createConnection({ host, port: 3310 });
    const fail = () => {
      socket.destroy();
      reject(new ApiError(503, "SCAN_FAILED", "Không thể quét tệp"));
    };
    socket.setTimeout(15000, fail);
    socket.on("error", fail);
    let result = "";
    socket.on("data", (chunk) => {
      result += chunk.toString();
      if (result.length > 2048) return fail();
      if (result.includes("\0")) {
        socket.destroy();
        resolve(result);
      }
    });
    socket.on("end", () => {
      if (!result.includes("\0")) fail();
    });
    socket.on("connect", () => {
      socket.write("zINSTREAM\0");
      for (let i = 0; i < buffer.length; i += 65536) {
        const block = buffer.subarray(i, i + 65536);
        const len = Buffer.alloc(4);
        len.writeUInt32BE(block.length);
        socket.write(len);
        socket.write(block);
      }
      socket.write(Buffer.alloc(4));
    });
  });
  check(
    reply === "stream: OK\0",
    422,
    "SCAN_REJECTED",
    "Tệp chưa vượt qua kiểm tra an toàn",
  );
  return type;
}
