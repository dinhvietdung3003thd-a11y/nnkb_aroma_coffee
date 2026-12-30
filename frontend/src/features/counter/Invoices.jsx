import "./invoices.css";
import { useState, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Input,
  InputNumber,
  Popconfirm,
  Select,
  Spin,
} from "antd";
import { Link } from "react-router-dom";
import { api } from "../../services/auth";
import "./invoices.css";
const path = "ai/ocr/jobs";
const labels = {
  QUEUED: "Đang chờ",
  RUNNING: "Đang đọc",
  SUCCEEDED: "Đã đọc",
  FAILED: "Đọc thất bại",
  CANCELLED: "Đã hủy",
};
const opt = (items) =>
  items.map((i) => ({ value: i.id, label: i.name + " · " + i.code }));
const write = (url, data, method = "POST", key = crypto.randomUUID()) =>
  api(url, method, data, { headers: { "Idempotency-Key": key } });
function Source({ job }) {
  const [page, turn] = useState(1),
    [line, choose] = useState(null),
    [src, show] = useState();
  const { pages, lines } = job.extraction;
  const image = useQuery({
    queryKey: ["invoice", job.id, page],
    queryFn: () =>
      api(path + "/" + job.id + "/pages/" + page, "GET", undefined, {
        blob: true,
      }),
    gcTime: 0,
  });
  useEffect(() => {
    if (!image.data) return;
    const url = URL.createObjectURL(image.data);
    show(url);
    return () => URL.revokeObjectURL(url);
  }, [image.data]);
  const { width, height } = pages[page - 1];
  const [x, y, right, bottom] = line?.box ?? [];
  return (
    <div className="paper">
      <div className="invoice-bar">
        <b>
          Bản gốc · {page}/{pages.length}
        </b>
        {pages.length > 1 && (
          <Select
            value={page}
            options={pages.map((_, i) => ({
              label: "Trang " + (i + 1),
              value: i + 1,
            }))}
            onChange={(v) => {
              choose(null);
              turn(v);
            }}
          />
        )}
      </div>
      {image.error ? (
        <Button onClick={() => image.refetch()}>Tải lại ảnh</Button>
      ) : image.data && src ? (
        <div className="scan">
          <img src={src} alt={"Hóa đơn trang " + page} />
          {line && (
            <span
              style={{
                left: (x / width) * 100 + "%",
                top: (y / height) * 100 + "%",
                width: ((right - x) / width) * 100 + "%",
                height: ((bottom - y) / height) * 100 + "%",
              }}
            />
          )}
        </div>
      ) : (
        <Spin />
      )}
      <p>Chọn dòng để đối chiếu trên ảnh. Điểm OCR chỉ để tham khảo.</p>
      <div className="scan-lines">
        {lines
          .filter((l) => l.page === page)
          .map((l, i) => (
            <button key={i} aria-pressed={l === line} onClick={() => choose(l)}>
              {l.text}
              <b>{Math.round(l.confidence)}</b>
            </button>
          ))}
      </div>
    </div>
  );
}
function Review({ job, refresh, user }) {
  const [doc, set] = useState(job.review),
    [dirty, mark] = useState(!job.reviewed),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const draft = "ai/ocr/drafts/" + job.draftId;
  function update(patch) {
    mark(true);
    set({ ...doc, ...patch });
  }
  function change(i, patch) {
    update({
      rows: doc.rows.map((r, j) => (i === j ? { ...r, ...patch } : r)),
    });
  }
  async function submit(confirm) {
    wait(true);
    fail("");
    try {
      await write(
        draft + (confirm ? "/confirm" : ""),
        {
          version: job.draftVersion,
          ...(confirm ? { acknowledged: true } : { review: doc }),
        },
        confirm ? "POST" : "PATCH",
      );
      await refresh();
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  const money = (key, title, obj = doc, fn = update) => (
    <label>
      {title}
      <InputNumber
        precision={0}
        min={0}
        value={obj[key]}
        onChange={(v) => fn({ [key]: v })}
      />
    </label>
  );
  const confirmed = job.reviewStatus === "CONFIRMED";
  return (
    <div className="invoice-grid">
      <Source job={job} />
      <div>
        {confirmed ? (
          <Alert
            type="success"
            message={"Đã tạo đơn mua nháp #" + job.purchaseOrderId}
            description={<Link to="/admin/inventory">Xem kho và mua hàng</Link>}
          />
        ) : (
          <>
            <Alert
              type="warning"
              message="AI có thể đọc sai. Hãy kiểm tra từng dòng."
              description={[
                job.options.duplicate && "Đã có tệp trùng nội dung.",
                job.extraction.candidates.warnings.length > 0 &&
                  "Có trường thiếu hoặc chưa chắc chắn.",
              ]
                .filter(Boolean)
                .join(" ")}
            />
            <label>
              Nhà cung cấp · {doc.supplierName || "Chưa nhận diện"}
              <Select
                placeholder="Chọn nhà cung cấp"
                showSearch
                optionFilterProp="label"
                options={opt(job.choices.suppliers)}
                value={doc.supplierId}
                onChange={(supplierId) => update({ supplierId })}
              />
            </label>
            <div className="invoice-pair">
              <label>
                Số hóa đơn
                <Input
                  value={doc.invoiceNumber ?? ""}
                  maxLength={128}
                  onChange={(e) => update({ invoiceNumber: e.target.value })}
                />
              </label>
              <label>
                Ngày lập
                <Input
                  type="date"
                  value={doc.invoiceDate ?? ""}
                  onChange={(e) =>
                    update({ invoiceDate: e.target.value || null })
                  }
                />
              </label>
            </div>
            {doc.rows.map((r, i) => (
              <article key={i}>
                <div className="invoice-bar">
                  <b>Dòng {i + 1}</b>
                  <Button
                    danger
                    type="text"
                    onClick={() =>
                      update({ rows: doc.rows.filter((_, j) => i !== j) })
                    }
                  >
                    Bỏ dòng
                  </Button>
                </div>
                <label>
                  Nguyên liệu · {r.description}
                  <Select
                    showSearch
                    optionFilterProp="label"
                    value={r.ingredientCandidateId}
                    options={opt(job.choices.ingredients)}
                    onChange={(ingredientCandidateId) =>
                      change(i, { ingredientCandidateId })
                    }
                  />
                </label>
                <div className="invoice-pair">
                  <label>
                    Số lượng
                    <Input
                      inputMode="decimal"
                      value={r.quantity}
                      onChange={(e) => change(i, { quantity: e.target.value })}
                    />
                  </label>
                  <label>
                    Đơn vị
                    <Input
                      maxLength={24}
                      value={r.unit}
                      onChange={(e) => change(i, { unit: e.target.value })}
                    />
                  </label>
                  {money("unitPriceVnd", "Đơn giá (đ)", r, (v) => change(i, v))}
                  {money("amountVnd", "Thành tiền (đ)", r, (v) => change(i, v))}
                </div>
              </article>
            ))}
            <Button
              onClick={() =>
                update({
                  rows: [
                    ...doc.rows,
                    {
                      ingredientCandidateId: null,
                      description: "",
                      quantity: "1",
                      unit: "",
                      unitPriceVnd: null,
                      amountVnd: null,
                    },
                  ],
                })
              }
            >
              Thêm dòng
            </Button>
            <div className="invoice-pair">
              {money("subtotal", "Tạm tính (đ)")}
              {money("tax", "Thuế (đ)")}
            </div>
            {money("total", "Tổng hóa đơn (đ)")}
            <p>
              Đơn mua nháp dùng giá trước thuế. Chỉ khi xác nhận nhận hàng mới
              thay đổi tồn kho.
            </p>
            {!dirty &&
              job.issues.map((msg, i) => (
                <Alert key={i} type="warning" message={msg} />
              ))}
            {error && <Alert type="error" message={error} />}
            <div className="invoice-bar">
              <Button loading={busy} onClick={() => submit(false)}>
                Lưu đối chiếu
              </Button>
              {user.permissions.includes("purchase.manage") && (
                <Popconfirm
                  title="Đã kiểm tra chứng từ và muốn tạo đơn mua nháp?"
                  okText="Tạo nháp"
                  cancelText="Quay lại"
                  onConfirm={() => submit(true)}
                >
                  <Button
                    disabled={dirty || !!job.issues.length || busy}
                    type="primary"
                  >
                    Tạo đơn mua nháp
                  </Button>
                </Popconfirm>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
export default function Invoices({ user }) {
  const [id, pick] = useState(),
    [file, choose] = useState(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const key = useRef(null);
  const jobs = useQuery({ queryKey: ["invoices"], queryFn: () => api(path) });
  const selected = id ?? jobs.data?.[0]?.id;
  const job = useQuery({
    queryKey: ["ocr", selected],
    queryFn: () => api(path + "/" + selected),
    enabled: !!selected,
    refetchInterval: (q) =>
      ["QUEUED", "RUNNING"].includes(q.state.data?.status) ? 1500 : false,
    refetchOnWindowFocus: false,
    gcTime: 0,
  });
  async function upload() {
    const data = new FormData();
    data.set("file", file);
    wait(true);
    fail("");
    try {
      const r = await write(path, data, "POST", key.current);
      pick(r.jobId);
      await jobs.refetch();
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  const current = job.data;
  return (
    <div className="invoice">
      <div className="invoice-bar">
        <label className="invoice-file">
          <span>{file?.name ?? "Chọn ảnh hoặc PDF"}</span>
          <input
            type="file"
            aria-label="Chứng từ"
            accept="image/png,image/jpeg,application/pdf"
            onChange={(e) => {
              key.current = crypto.randomUUID();
              choose(e.target.files[0]);
            }}
          />
        </label>
        <Button type="primary" disabled={!file} loading={busy} onClick={upload}>
          Đọc chứng từ
        </Button>
      </div>
      <p>
        JPEG, PNG hoặc PDF · Tối đa 10 MB và 10 trang. Chỉ tải chứng từ được
        phép xử lý.
      </p>
      {(error || job.error || jobs.error) && (
        <Alert
          type="error"
          message={error || job.error?.message || jobs.error?.message}
        />
      )}
      <div className="invoice-bar">
        <Select
          aria-label="Lần tải lên"
          value={selected}
          onChange={pick}
          placeholder="Chưa có chứng từ"
          options={jobs.data?.map((j) => ({
            value: j.id,
            label:
              "#" +
              j.id +
              " · " +
              new Date(j.createdAt).toLocaleString("vi-VN"),
          }))}
        />
        <strong>{labels[current?.status]}</strong>
      </div>
      {current?.status === "FAILED" && (
        <Alert
          type="error"
          message="Không đọc được hóa đơn. Hãy kiểm tra tệp và tải lại."
        />
      )}
      {job.isFetching && <Spin />}
      {current?.extraction && (
        <Review
          key={current.id + "-" + current.draftVersion}
          job={current}
          refresh={job.refetch}
          user={user}
        />
      )}
    </div>
  );
}
