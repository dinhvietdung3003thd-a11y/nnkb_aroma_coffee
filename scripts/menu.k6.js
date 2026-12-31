import http from "k6/http";
import { check } from "k6";
export const options = {
  scenarios: {
    menu: {
      executor: "per-vu-iterations",
      vus: 50,
      iterations: 1,
      maxDuration: "45s",
    },
  },
  thresholds: {
    checks: ["rate==1"],
    http_req_failed: ["rate==0"],
    http_req_duration: ["p(95)<500"],
  },
};
export default function () {
  for (const endpoint of ["categories", "menu?q=SP001", "products/sp001"]) {
    const result = http.get("http://nginx:8080/api/v1/public/" + endpoint, {
      timeout: "10s",
    });
    check(result, {
      "HTTP 200": (r) => r.status === 200,
      "Seed data returned": (r) => {
        if (r.status !== 200) return false;
        const data = r.json("data");
        return Array.isArray(data) ? data.length > 0 : data?.slug === "sp001";
      },
    });
  }
}
