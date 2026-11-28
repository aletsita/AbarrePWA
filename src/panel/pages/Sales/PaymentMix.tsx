import { IonIcon } from '@ionic/react';
import { walletOutline } from 'ionicons/icons';
import { money, PAYMENT_LABEL, type PaymentMethod, type Sale } from '../../../data/models';

export const METHOD_COLOR: Record<PaymentMethod, string> = {
  credito: '#E09A00',
  en_linea: '#123F8C',
  efectivo: '#15803D',
  tarjeta: '#5B8DEF',
  transferencia: '#8A93A5',
};

interface Part {
  label: string;
  color: string;
  amount: number;
  pct: number;
}

// Porcentajes enteros que suman 100 (residuo mayor)
function percents(amounts: number[]) {
  const total = amounts.reduce((a, b) => a + b, 0);
  if (!total) return amounts.map(() => 0);
  const raw = amounts.map((a) => (a / total) * 100);
  const out = raw.map(Math.floor);
  const order = raw.map((r, i) => [r - Math.floor(r), i]).sort((a, b) => b[0] - a[0]);
  const missing = 100 - out.reduce((a, b) => a + b, 0);
  for (let k = 0; k < missing; k++) out[order[k][1]]++;
  return out;
}

// Cómo te pagaron: reparto del periodo por forma de pago (las 4 más grandes; si hay más, el resto va en «Otros»)
export function PaymentMix({ sales }: { sales: Sale[] }) {
  const by = new Map<PaymentMethod, number>();
  sales.forEach((s) => by.set(s.method, (by.get(s.method) ?? 0) + s.total));
  let groups = [...by.entries()]
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([m, v]) => ({ label: PAYMENT_LABEL[m], color: METHOD_COLOR[m], amount: v }));
  if (groups.length > 4) {
    const rest = groups.slice(3).reduce((n, g) => n + g.amount, 0);
    groups = [...groups.slice(0, 3), { label: 'Otros', color: '#C3CAD6', amount: rest }];
  }
  const pcts = percents(groups.map((g) => g.amount));
  const parts: Part[] = groups.map((g, i) => ({ ...g, pct: pcts[i] }));

  return (
    <section className="sales-mix" aria-labelledby="sales-mix-title">
      <h2 id="sales-mix-title" className="sales-mix-title">
        <span className="sales-mix-icon"><IonIcon icon={walletOutline} aria-hidden="true" /></span>
        Cómo te pagaron
      </h2>
      {parts.length === 0 ? (
        <>
          <span className="sales-mix-bar is-empty" />
          <p className="sales-mix-none">Sin ventas en este periodo.</p>
        </>
      ) : (
        <>
          <span className="sales-mix-bar" role="img" aria-label={parts.map((p) => `${p.label} ${p.pct} %`).join(', ')}>
            {parts.map((p) => (
              <span key={p.label} style={{ flexGrow: p.amount, background: p.color }} />
            ))}
          </span>
          <ul className="sales-mix-legend">
            {parts.map((p) => (
              <li key={p.label}>
                <i style={{ background: p.color }} aria-hidden="true" />
                <span className="sales-mix-name">{p.label}</span>
                <strong>{p.pct} %</strong>
                <span className="money sales-mix-amt">{money(p.amount)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
