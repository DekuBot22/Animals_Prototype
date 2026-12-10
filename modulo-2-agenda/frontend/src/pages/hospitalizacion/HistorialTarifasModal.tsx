// Feature M2-002
import { useEffect, useState } from 'react';
import {
  listarHistorialTarifas,
  type EntradaTarifa,
  type JaulaAdministrativa,
} from '../../api/jaulas';
import { Button } from '../../components/ui/Button';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Modal } from '../../components/ui/Modal';
import tabla from '../../components/ui/Tabla.module.css';
import { formatearFechaHora } from '../../lib/fechas';
import { formatearImporte } from '../../lib/importes';
import { CATEGORIAS } from './etiquetas-jaulas';

interface Props {
  jaula: JaulaAdministrativa;
  zonaHoraria: string;
  alCerrar(): void;
}

export function HistorialTarifasModal({ jaula, zonaHoraria, alCerrar }: Props) {
  const [entradas, setEntradas] = useState<EntradaTarifa[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const { jaulaId, codigo } = jaula;

  useEffect(() => {
    let vigente = true;
    listarHistorialTarifas(jaulaId)
      .then(({ items }) => {
        if (vigente) setEntradas(items);
      })
      .catch((fallo: unknown) => {
        if (vigente) setError(fallo instanceof Error ? fallo.message : 'Inténtelo de nuevo.');
      });
    return () => {
      vigente = false;
    };
  }, [jaulaId, revision]);

  function reintentar() {
    setError(null);
    setRevision((actual) => actual + 1);
  }

  return (
    <Modal
      titulo={`Historial de tarifas de ${codigo}`}
      ancho="ancho"
      onCerrar={alCerrar}
      acciones={
        <Button variant="secondary" onClick={alCerrar}>
          Cerrar
        </Button>
      }
    >
      {error !== null ? (
        <ErrorDeCarga mensaje={error} onReintentar={reintentar} />
      ) : entradas === null ? (
        <Cargando texto="Cargando historial…" />
      ) : entradas.length === 0 ? (
        <Vacio titulo="Esta jaula todavía no tiene cambios de tarifa o impuesto" />
      ) : (
        <div className={tabla.envoltura}>
          <table className={tabla.tabla} aria-label="Historial de tarifas">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Tarifa</th>
                <th>Categoría de impuesto</th>
              </tr>
            </thead>
            <tbody>
              {entradas.map((entrada) => (
                <tr key={entrada.historialId}>
                  <td>{formatearFechaHora(entrada.cambiadoEn, zonaHoraria)}</td>
                  <td>
                    {formatearImporte(entrada.tarifaAnterior)} →{' '}
                    {formatearImporte(entrada.tarifaNueva)}
                  </td>
                  <td>
                    {CATEGORIAS[entrada.categoriaAnterior]} → {CATEGORIAS[entrada.categoriaNueva]}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}
