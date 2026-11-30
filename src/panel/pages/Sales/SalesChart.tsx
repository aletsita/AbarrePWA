import type { Sale } from '../../../data/models';

const DAY = 86400000;
const INITIAL = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];

// Monto corto para la etiqueta sobre la barra: $850, $1.2k
const short = (v: number) => (v >= 1000 ? `$${(v / 1000).toFixed(v >= 10000 ? 0 : 1).replace(/\.0$/, '')}k` : `$${Math.round(v)}`);
const dayName = (d: Date) => d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'short' });

interface Bar {
  label: string;
  title: string;
  total: number;
}

// Barras del periodo con las ventas ya cargadas (sin pedir nada a la API):
// 7 días, una por día; 30 días, una por semana. Hoy y Ayer no llevan gráfica.
function bars(sales: Sale[], range: string): Bar[] | null {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  if (range === 'semana') {
    return Array.from({ length: 7 }, (_, i) => {
      const from = new Date(start.getTime() - (6 - i) * DAY);
      const to = from.getTime() + DAY;
      const total = sales.filter((s) => +new Date(s.date) >= +from && +new Date(s.date) < to).reduce((n, s) => n + s.total, 0);
      return { label: INITIAL[from.getDay()], title: dayName(from), total };
    });
  }
  if (range === 'todo') {
    // 30 días en 5 bloques: cuatro semanas completas y los 2 días más recientes
    const first = start.getTime() - 29 * DAY;
    return Array.from({ length: 5 }, (_, i) => {
      const from = new Date(first + i * 7 * DAY);
      const to = Math.min(first + (i + 1) * 7 * DAY, start.getTime() + DAY);
      const total = sales.filter((s) => +new Date(s.date) >= +from && +new Date(s.date) < to).reduce((n, s) => n + s.total, 0);
      return { label: String(from.getDate()), title: `semana del ${from.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })}`, total };
    });
  }
  return null;
}

export function SalesChart({ sales, range }: { sales: Sale[]; range: string }) {
  const data = bars(sales, range);
  if (!data) return null;
  const max = Math.max(...data.map((b) => b.total), 1);
  const summary = data.map((b) => `${b.title}: $${b.total.toFixed(2)}`).join('; ');
  return (
    <div className="sales-chart" role="img" aria-label={`Ventas por ${range === 'todo' ? 'semana' : 'día'}. ${summary}`}>
      {data.map((b, i) => (
        <span key={i} className={`sales-chart-col ${b.total ? '' : 'is-empty'}`}>
          <span className="sales-chart-amt">{b.total ? short(b.total) : ''}</span>
          <span className="sales-chart-bar" style={{ height: `${Math.max(6, (b.total / max) * 56)}px` }} />
          <span className="sales-chart-label">{b.label}</span>
        </span>
      ))}
    </div>
  );
}
