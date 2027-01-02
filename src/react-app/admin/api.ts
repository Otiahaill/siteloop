async function parse(response: Response) {
  const text = await response.text();
  const data = text ? (JSON.parse(text) as { error?: string }) : {};
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data;
}

export async function adminGet<T>(path: string): Promise<T> {
  const response = await fetch(path, { credentials: "include" });
  return parse(response) as Promise<T>;
}

export async function adminSend<T>(path: string, body?: unknown, method = "POST"): Promise<T> {
  const response = await fetch(path, {
    method,
    credentials: "include",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : {};
  if (!response.ok) throw new Error((data as { error?: string }).error || "Request failed");
  return data as T;
}

export function money(cents: number, currency = "GBP") {
  const locale = currency === "USD" ? "en-US" : currency === "KES" ? "en-KE" : currency === "AUD" ? "en-AU" : "en-GB";
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(cents / 100);
}

export function bytesLabel(bytes: number) {
  if (bytes >= 1_073_741_824) return `${(bytes / 1_073_741_824).toFixed(1)} GB`;
  if (bytes >= 1_048_576) return `${Math.round(bytes / 1_048_576)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}
