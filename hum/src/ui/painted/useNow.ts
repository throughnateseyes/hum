import { useEffect, useState } from 'react';

/** the time, refreshed every few seconds while `on` (the screens show whole minutes) */
export function useNow(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const id = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, [on]);
  return now;
}
