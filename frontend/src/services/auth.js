import { create } from "zustand";
export const useSession = create(() => ({ user: null, ready: false }));
let token;
let pending;
const csrf = () => localStorage.getItem("aroma.csrf");
function accept(data) {
  token = data.accessToken;
  localStorage.setItem("aroma.csrf", data.csrfToken);
}
export function clearSession() {
  token = null;
  sessionStorage.removeItem("aroma.table");
  sessionStorage.removeItem("aroma.history");
  sessionStorage.removeItem("aroma.chat");
  localStorage.removeItem("aroma.csrf");
  useSession.setState({ user: null, ready: true });
}
async function send(path, method, data, headers = {}) {
  return fetch("/api/v1/" + path, {
    method,
    headers: {
      ...(data instanceof FormData
        ? {}
        : { "Content-Type": "application/json" }),
      ...headers,
      ...(token ? { Authorization: "Bearer " + token } : {}),
      "X-CSRF-Token": csrf() ?? "",
    },
    body: data instanceof FormData ? data : JSON.stringify(data),
    signal: AbortSignal.timeout(10000),
  });
}
async function rotate() {
  if (!csrf()) return false;
  const res = await send("auth/refresh", "POST", {});
  if (!res.ok) {
    if ([401, 403].includes(res.status)) clearSession();
    return false;
  }
  accept((await res.json()).data);
  return true;
}
function refresh() {
  if (!pending)
    pending = (
      navigator.locks
        ? navigator.locks.request("aroma-session", rotate)
        : rotate()
    ).finally(() => {
      pending = null;
    });
  return pending;
}
export async function api(path, method = "GET", data, options = {}) {
  let res = await send(path, method, data, options.headers);
  if (
    res.status === 401 &&
    token &&
    !["auth/login", "auth/logout", "auth/change-password"].includes(path) &&
    (await refresh())
  )
    res = await send(path, method, data, options.headers);
  if (res.status === 204) return null;
  if (res.ok && options.blob && res.status !== 202) return res.blob();
  const payload = await res.json();
  if (!res.ok)
    throw Error(payload.error?.message || "Không thể hoàn thành yêu cầu");
  return options.full ? payload : payload.data;
}
export async function loadUser() {
  const user = await api("auth/me");
  useSession.setState({ user, ready: true });
}
export async function start() {
  try {
    if (await refresh()) await loadUser();
  } finally {
    useSession.setState({ ready: true });
  }
}
export async function login(values) {
  accept(await api("auth/login", "POST", values));
  await loadUser();
}

export const accessToken = () => token;
