// Feature M3-011
import { medios, type TotalesPorMedio } from '../../api/caja';
import tabla from '../../components/ui/Tabla.module.css';
import { formatearImporte } from '../../lib/importes';

export function dinero(importe: string | null) {
  if (importe === null) return '—';
  return importe.startsWith('-')
    ? '−' + formatearImporte(importe.slice(1))
    : formatearImporte(importe);
}
export function TotalesCaja({ totales }: { totales: TotalesPorMedio }) {
  return (
    <div className={tabla.envoltura}>
      <table className={tabla.tabla} aria-label="Totales por medio de pago">
        <thead>
          <tr>
            <th>Medio</th>
            <th>Pagos</th>
            <th>Devoluciones</th>
            <th>Neto</th>
          </tr>
        </thead>
        <tbody>
          {(Object.keys(medios) as (keyof TotalesPorMedio)[]).map((medio) => {
            const t = totales[medio];
            return (
              <tr key={medio}>
                <th scope="row">{medios[medio]}</th>
                <td>{dinero(t.pagos)}</td>
                <td>{dinero(t.devoluciones)}</td>
                <td>{dinero(t.neto)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
