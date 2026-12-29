import { parse } from "csv-parse/sync";
import { stringify } from "csv-stringify/sync";
import { XMLParser, XMLBuilder, XMLValidator } from "fast-xml-parser";
import yauzl from "yauzl";
import writeXlsx from "write-excel-file/node";
import { ApiError } from "../auth/validator.js";
export const headers = [
  "ProductID",
  "ProductName",
  "PathImage",
  "ProductType",
  "Quantity",
  "Unit",
  "Price",
  "Description",
  "CreateDate",
  "UpdateDate",
  "Code",
  "TrackingMode",
  "Status",
  "Version",
];
export const mime = {
  csv: "text/csv",
  json: "application/json",
  xml: "application/xml",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};
const array = (value) =>
  value == null ? [] : Array.isArray(value) ? value : [value];
const invalid = () => {
  throw new ApiError(
    422,
    "INVALID_FILE",
    "Tệp không đúng mẫu, chứa nội dung không an toàn hoặc vượt giới hạn",
  );
};
const risky = /^[\s]*[=+@-]|^[\t\r\n]/;
function xml(text) {
  if (
    /<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(text) ||
    XMLValidator.validate(text) !== true
  )
    invalid();
  return new XMLParser({
    ignoreAttributes: false,
    parseTagValue: false,
    trimValues: false,
    removeNSPrefix: true,
  }).parse(text);
}
function zipParts(buffer) {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(buffer, { lazyEntries: true }, (error, zip) => {
      if (error) return reject(error);
      let total = 0;
      const parts = new Map();
      const fail = (e) => {
        zip.close();
        reject(e);
      };
      if (zip.entryCount > 100) return fail(Error());
      zip.on("error", fail);
      zip.on("end", () => resolve(parts));
      zip.on("entry", (entry) => {
        const name = entry.fileName;
        total += entry.uncompressedSize;
        if (
          total > 24 * 1024 * 1024 ||
          entry.isEncrypted() ||
          /vbaProject|externalLinks|embeddings|\.bin$/i.test(name) ||
          parts.has(name)
        )
          return fail(Error());
        if (
          !["xl/sharedStrings.xml", "xl/worksheets/sheet1.xml"].includes(name)
        )
          return zip.readEntry();
        zip.openReadStream(entry, (err, stream) => {
          if (err) return fail(err);
          const chunks = [];
          stream.on("error", fail);
          stream.on("data", (chunk) => chunks.push(chunk));
          stream.on("end", () => {
            parts.set(name, Buffer.concat(chunks).toString("utf8"));
            zip.readEntry();
          });
        });
      });
      zip.readEntry();
    });
  });
}
async function matrix(buffer) {
  const parts = await zipParts(buffer);
  const strings = parts.has("xl/sharedStrings.xml")
    ? array(xml(parts.get("xl/sharedStrings.xml")).sst.si)
    : [];
  const rows = array(
    xml(parts.get("xl/worksheets/sheet1.xml")).worksheet.sheetData.row,
  );
  if (rows.length > 5001) invalid();
  return rows.map((row) => {
    const result = [];
    for (const cell of array(row.c)) {
      const m = /^([A-Z])\d+$/.exec(cell["@_r"]);
      if (
        !m ||
        cell.f !== undefined ||
        !["s", "n", "inlineStr", "str", undefined].includes(cell["@_t"])
      )
        invalid();
      const value =
        cell["@_t"] === "s"
          ? strings[Number(cell.v)]?.t
          : (cell.is?.t ?? cell.v ?? "");
      const pos = m[1].charCodeAt(0) - 65;
      if (result[pos] !== undefined) invalid();
      result[pos] = String(value?.["#text"] ?? value ?? "");
    }
    return result;
  });
}
export async function decode(format, buffer) {
  try {
    let rows;
    const text =
      format === "xlsx"
        ? ""
        : new TextDecoder("utf8", { fatal: true }).decode(buffer);
    if (format === "json") rows = JSON.parse(text);
    else if (format === "xml") rows = array(xml(text).Products.Product);
    else {
      const [keys, ...body] =
        format === "csv"
          ? parse(text, {
              bom: true,
              skip_empty_lines: true,
              to: 5002,
              max_record_size: 32768,
            })
          : await matrix(buffer);
      if (
        !keys ||
        new Set(keys).size !== keys.length ||
        keys.some((key) => !headers.includes(key))
      )
        invalid();
      rows = body.map((row) =>
        Object.fromEntries(
          keys.map((key, i) => {
            const value = row[i] ?? "";
            return [
              key,
              format === "csv" &&
              value.startsWith("'") &&
              risky.test(value.slice(1))
                ? value.slice(1)
                : value,
            ];
          }),
        ),
      );
    }
    if (
      !Array.isArray(rows) ||
      !rows.length ||
      rows.length > 5000 ||
      rows.some(
        (row) => !row || Object.keys(row).some((k) => !headers.includes(k)),
      )
    )
      invalid();
    return rows;
  } catch {
    invalid();
  }
}
export async function encode(format, items) {
  const rows = items.map((p) => [
    p.productId,
    p.productName,
    p.pathImage ?? "",
    p.productType,
    p.quantity,
    p.unit,
    p.price,
    p.description,
    new Date(p.createDate).toISOString(),
    new Date(p.updateDate).toISOString(),
    p.code,
    p.trackingMode,
    p.status,
    p.version,
  ]);
  if (format === "csv")
    return Buffer.from(
      stringify(
        [
          headers,
          ...rows.map((row) =>
            row.map((v) =>
              typeof v === "string" && risky.test(v) ? "'" + v : v,
            ),
          ),
        ],
        { bom: true },
      ),
    );
  if (format === "xlsx")
    return writeXlsx(
      [headers, ...rows].map((row) =>
        row.map((value) => ({
          value,
          type: typeof value === "number" ? Number : String,
        })),
      ),
    ).toBuffer();
  const objects = rows.map((row) =>
    Object.fromEntries(headers.map((key, i) => [key, row[i]])),
  );
  return Buffer.from(
    format === "json"
      ? JSON.stringify(objects)
      : new XMLBuilder().build({ Products: { Product: objects } }),
  );
}
