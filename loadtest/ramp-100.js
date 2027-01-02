import { sleep } from "k6";
import { cookieFrom, login, smokeOnce } from "./common.js";
export { handleSummary } from "./summary.js";

// ~100 req/s peak. smokeOnce issues 3 requests, so 34 VUs * ~1 iter/s ≈ 100 req/s.
// Duration is short so the run stays inside the Workers Free 100,000 requests/day cap.
export const options = {
  scenarios: {
    ramp: {
      executor: "ramping-arrival-rate",
      startRate: 10,
      timeUnit: "1s",
      preAllocatedVUs: 50,
      maxVUs: 80,
      stages: [
        { target: 20, duration: "20s" },
        { target: 34, duration: "20s" },
        { target: 34, duration: "30s" },
        { target: 0, duration: "10s" },
      ],
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.05"],
    http_req_duration: ["p(95)<2500"],
    app_errors: ["rate<0.05"],
  },
};

export function setup() {
  const res = login();
  return { cookie: cookieFrom(res) };
}

export default function (data) {
  smokeOnce(data.cookie);
  sleep(0.1);
}
