import { sleep } from "k6";
import { cookieFrom, login, smokeOnce } from "./common.js";
export { handleSummary } from "./summary.js";

export const options = {
  vus: 1,
  iterations: 5,
  thresholds: {
    http_req_failed: ["rate<0.05"],
    http_req_duration: ["p(95)<2000"],
    app_errors: ["rate<0.05"],
  },
};

export function setup() {
  const res = login();
  return { cookie: cookieFrom(res) };
}

export default function (data) {
  smokeOnce(data.cookie);
  sleep(1);
}
