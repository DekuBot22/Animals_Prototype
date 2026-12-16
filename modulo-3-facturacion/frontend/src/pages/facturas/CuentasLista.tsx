// Feature M3-010
import { useState, type FormEvent } from 'react';
import { listarCuentas } from '../../api/facturas';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Paginacion } from '../../components/ui/Paginacion';
import { Pill } from '../../components/ui/Pill';
import styles from '../../components/ui/Pantalla.module.css';
import tabla from '../../components/ui/Tabla.module.css';
import { formatearImporte } from '../../lib/importes';
import { usarCarga } from './usarCarga';

export function CuentasLista({ onAbrir }: { onAbrir(tutorId: string): void }) {
  const [q, setQ] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [pagina, setPagina] = useState(1);
  const { datos, error, recargar } = usarCarga(
    () => listarCuentas(busqueda, pagina),
    [busqueda, pagina],
  );

  function buscar(evento: FormEvent) {
    evento.preventDefault();
    setPagina(1);
    setBusqueda(q.trim());
  }

  return (
    <div className={styles.pagina}>
      <form onSubmit={buscar} className={styles.filtros} role="search">
        <Campo etiqueta="Buscar tutor">
          {(props) => (
            <input
              {...props}
              className="control"
              maxLength={100}
              placeholder="Nombre o documento"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          )}
        </Campo>
        <Button type="submit">Buscar</Button>
      </form>
      {error ? (
        <ErrorDeCarga mensaje={error} onReintentar={recargar} />
      ) : !datos ? (
        <Cargando />
      ) : datos.items.length === 0 ? (
        <Vacio
          titulo={
            busqueda ? 'Ningún tutor coincide con la búsqueda' : 'No hay cuentas por facturar'
          }
          descripcion={busqueda ? undefined : 'Los cargos pendientes de la sede aparecen aquí.'}
        />
      ) : (
        <>
          <div className={tabla.envoltura}>
            <table className={tabla.tabla} aria-label="Cuentas por facturar">
              <thead>
                <tr>
                  <th>Tutor</th>
                  <th>Documento</th>
                  <th>Cargos pendientes</th>
                  <th>Total estimado</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {datos.items.map((cuenta) => (
                  <tr key={cuenta.tutorId}>
                    <td>
                      {cuenta.tutorNombre ?? 'Sin nombre'}{' '}
                      {cuenta.hospitalizacionEnCurso && (
                        <Pill label="Hospitalización en curso" variant="warning" />
                      )}
                    </td>
                    <td>{cuenta.tutorDocumento ?? '—'}</td>
                    <td>{cuenta.cargosPendientes}</td>
                    <td>{formatearImporte(cuenta.totalEstimado)}</td>
                    <td>
                      <Button
                        variant="secondary"
                        aria-label={'Abrir la cuenta de ' + (cuenta.tutorNombre ?? 'tutor')}
                        onClick={() => onAbrir(cuenta.tutorId)}
                      >
                        Abrir
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Paginacion
            pagina={datos.pagina}
            tamanoPagina={datos.tamanoPagina}
            total={datos.total}
            onCambiar={setPagina}
          />
        </>
      )}
    </div>
  );
}
