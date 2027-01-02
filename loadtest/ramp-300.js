import { sleep } from "k6";
import { cookieFrom, login, smokeOnce } from "./common.js";
export { handleSummary } from "./summary.js";

// ~300 req/s peak. Keep this run short: 300 req/s for a few minutes would burn
// the Workers Free 100,000 requests/day allowance and a large share of D1 reads.
export const options = {
  scenarios: {
    ramp: {
      executor: "ramping-arrival-rate",
      startRate: 20,
      timeUnit: "1s",
      preAllocatedVUs: 80,
      maxVUs: 150,
      stages: [
        { target: 40, duration: "15s" },
        { target: 100, duration: "15s" },
        { target: 100, duration: "20s" },
        { target: 0, duration: "10s" },
      ],
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.1"],
    http_req_duration: ["p(95)<3000"],
    app_errors: ["rate<0.1"],
  },
};

export function setup() {
  const res = login();
  return { cookie: cookieFrom(res) };
}

export default function (data) {
  smokeOnce(data.cookie);
  sleep(0.05);
}
