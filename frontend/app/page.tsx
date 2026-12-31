'use client';

import { useEffect, useState } from 'react';

const base = process.env.NEXT_PUBLIC_API_URL || (process.env.NODE_ENV === 'production'
  ? 'https://ecommercebac.bitsparkglobal.com' : 'http://localhost:4000');
const url = new URL('/api/health', base).href;

export default function Home() {
  const [state, setState] = useState('Checking');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    let active = true;
    setState('Checking');
    fetch(url, {cache:'no-store', signal:controller.signal})
      .then(async response => {
        const data = await response.json();
        if (!response.ok || data.status !== 'ok' || data.service !== 'bitspark-api') throw Error();
        if (active) setState('Connected');
      })
      .catch(() => { if (active) setState('Unavailable'); })
      .finally(() => clearTimeout(timeout));
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [attempt]);
  return <main>
    <header><b>Bitspark Global</b> / Commerce</header>
    <section>
      <small>DEPLOYMENT CHECK</small>
      <h1>Service status</h1>
      <div>Next.js frontend <strong>Online</strong></div>
      <div>NestJS API <strong data-state={state} role="status">{state}</strong></div>
      <p><a href={url}>{url}</a></p>
      {state === 'Unavailable' && <p>Check the API deployment, HTTPS and allowed frontend origin.</p>}
      <button disabled={state === 'Checking'} onClick={() => retry(n => n+1)}>Check again ↻</button>
    </section>
  </main>;
}
