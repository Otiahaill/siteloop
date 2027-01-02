import { useEffect, useState } from "react";
import { apiUrl } from "../lib/api-base";

type AppConfig = {
  appEnv?: string;
  testCopy?: boolean;
};

export function TestCopyBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetch(apiUrl("/api/config"), { credentials: "include" })
      .then(async (response) => {
        if (!response.ok) return null;
        return (await response.json()) as AppConfig;
      })
      .then((config) => {
        if (cancelled || !config) return;
        setVisible(config.appEnv === "staging" || config.testCopy === true);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  if (!visible) return null;

  return (
    <div className="test-copy-banner" role="status">
      TEST COPY
    </div>
  );
}
