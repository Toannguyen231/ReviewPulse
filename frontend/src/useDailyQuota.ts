import { useEffect, useState } from 'react';
import { fetchQuota, quotaChanged, type DailyQuota } from './api';

// The desktop sidebar and mobile drawer share this subscription.
export function useDailyQuota() {
  const [quota, setQuota] = useState<DailyQuota | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let pending: AbortController | undefined;
    let timer: number | undefined;

    async function refresh() {
      pending?.abort();
      window.clearTimeout(timer);
      const controller = new AbortController();
      pending = controller;
      try {
        const data = await fetchQuota(controller.signal);
        if (controller.signal.aborted) return;
        setQuota(data);
        setFailed(false);
        const expiresAt = (data.plan_expires_at ?? 0) * 1000;
        const creditExpiresAt = (data.credit_expires_at ?? 0) * 1000;
        const nextChange = Math.min(
          Date.parse(data.resets_at),
          expiresAt > Date.now() ? expiresAt : Infinity,
          creditExpiresAt > Date.now() ? creditExpiresAt : Infinity,
        );
        const untilReset = nextChange - Date.now();
        timer = window.setTimeout(refresh, untilReset > 0 ? untilReset + 500 : 60_000);
      } catch {
        if (controller.signal.aborted) return;
        setQuota(null);
        setFailed(true);
      }
    }

    void refresh();
    window.addEventListener(quotaChanged, refresh);
    window.addEventListener('focus', refresh);
    return () => {
      pending?.abort();
      window.clearTimeout(timer);
      window.removeEventListener(quotaChanged, refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  return { quota, failed };
}
