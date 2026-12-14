import { useEffect, useState } from 'react';
import { backend } from '../services/session';

const messages = {
  loading: 'Checking usage…',
  missing_key: 'Set OPENROUTER_API_KEY in backend/.env and restart the backend.',
  invalid_key: 'Key rejected (401). Check OPENROUTER_API_KEY and restart the backend.',
  credit_error: 'Credit check failed (402). Check your OpenRouter balance.',
  rate_limited: 'Usage check rate-limited. Retrying in one minute.',
  unavailable: 'Usage unavailable. Retrying in one minute.',
};

type Usage = { status: keyof typeof messages } | {
  status: 'ok'; usage: number; limit: number | null; remaining: number | null;
  free_requests: { used: number; limit: number } | null;
};

const dollars = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', maximumFractionDigits: 4,
});

function Meter({ used, limit, label }: { used: number; limit: number; label: string }) {
  const fraction = limit === 0 ? 1 : Math.max(0, Math.min(1, used / limit));
  return <progress aria-label={label} max={1} value={fraction} className={fraction >= 0.9 ? 'near-limit' : ''} />;
}

export default function OpenRouterUsage({ session }: { session: string }) {
  const [usage, setUsage] = useState<Usage>({ status: 'loading' });
  useEffect(() => {
    let active = true;
    let timer: number;
    async function refresh() {
      let next: Usage;
      try {
        next = await backend<Usage>('usage', { session });
      } catch {
        next = { status: 'unavailable' };
      }
      if (active) {
        setUsage(next);
        timer = window.setTimeout(refresh, 60_000);
      }
    }
    void refresh();
    return () => { active = false; window.clearTimeout(timer); };
  }, [session]);

  return <section className="router-usage" aria-label="OpenRouter usage">
    <strong>OpenRouter</strong>
    {usage.status !== 'ok' ? <span>{messages[usage.status]}</span> : <>
      {usage.limit !== null && usage.remaining !== null ? <div>
        <span>Key budget · {dollars.format(Math.max(0, usage.remaining))} left of {dollars.format(usage.limit)}</span>
        <Meter used={usage.limit - usage.remaining} limit={usage.limit} label="Key budget used" />
      </div> : <span>Key spend to date · {dollars.format(usage.usage)} · Uncapped</span>}
      {usage.free_requests && <div>
        <span>Free-model requests used today (UTC) · {usage.free_requests.used} / {usage.free_requests.limit}</span>
        <Meter {...usage.free_requests} label="Daily free requests used" />
      </div>}
    </>}
  </section>;
}
