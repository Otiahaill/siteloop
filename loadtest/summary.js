export function handleSummary(data) {
  const p95 = data.metrics.http_req_duration?.values?.["p(95)"];
  const errorRate = data.metrics.http_req_failed?.values?.rate ?? data.metrics.app_errors?.values?.rate;
  const d1 = data.metrics.d1_duration_ms?.values;
  const lines = [
    "",
    "Site Loop load test summary",
    `p95 latency: ${p95 != null ? `${p95.toFixed(1)} ms` : "n/a"}`,
    `error rate: ${errorRate != null ? `${(errorRate * 100).toFixed(2)}%` : "n/a"}`,
    `D1 duration p95: ${d1?.["p(95)"] != null ? `${d1["p(95)"].toFixed(2)} ms` : "n/a"}`,
    `D1 duration avg: ${d1?.avg != null ? `${d1.avg.toFixed(2)} ms` : "n/a"}`,
    "",
  ];
  return {
    stdout: lines.join("\n"),
  };
}
