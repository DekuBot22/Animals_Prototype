// Feature M3-011
import { useState, type FormEvent } from 'react';
import { consultarArqueos, type FiltrosCaja } from '../../api/caja';
import { consultarSedesActivas } from '../../api/plataforma';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Paginacion } from '../../components/ui/Paginacion';
import styles from '../../components/ui/Pantalla.module.css';
import tabla from '../../components/ui/Tabla.module.css';
import { formatearFechaHora } from '../../lib/fechas';
import { usarCarga } from '../facturas/usarCarga';
import { dinero, TotalesCaja } from './TotalesCaja';

const inicial: FiltrosCaja = { desde: '', hasta: '', sedeId: '', cajeroId: '' };
export function ArqueosDeCajaPage() {
  const { sesion } = useAuth();
  const [borrador, setBorrador] = useState(inicial);
  const [filtros, setFiltros] = useState(inicial);
  const [pagina, setPagina] = useState(1);
  const sedes = usarCarga(consultarSedesActivas, []);
  const { datos, error, recargar } = usarCarga(
    () => consultarArqueos(filtros, pagina),
    [filtros, pagina],
  );
  const nombres = new Map(sedes.datos?.items.map((s) => [s.sedeId, s.nombre]));
  const cajeros = new Map(datos?.items.map((s) => [s.cajeroId, s.cajeroNombre]));
  function buscar(e: FormEvent) {
    e.preventDefault();
    setPagina(1);
    setFiltros({ ...borrador });
  }
  function cambiar(campo: keyof FiltrosCaja, valor: string) {
    setBorrador({ ...borrador, [campo]: valor });
  }
  return (
    <div className={styles.pagina}>
      <h1 className={styles.titulo}>Arqueos de caja</h1>
      <form className={styles.filtros} role="search" onSubmit={buscar}>
        <Campo etiqueta="Desde">
          {(props) => (
            <input
              {...props}
              className="control"
              type="date"
              value={borrador.desde}
              onChange={(e) => cambiar('desde', e.target.value)}
            />
          )}
        </Campo>
        <Campo etiqueta="Hasta">
          {(props) => (
            <input
              {...props}
              className="control"
              type="date"
              value={borrador.hasta}
              onChange={(e) => cambiar('hasta', e.target.value)}
            />
          )}
        </Campo>
        <Campo etiqueta="Sede">
          {(props) => (
            <select
              {...props}
              className="control"
              value={borrador.sedeId}
              onChange={(e) => cambiar('sedeId', e.target.value)}
            >
              <option value="">Todas las sedes</option>
              {sedes.datos?.items.map((s) => (
                <option key={s.sedeId} value={s.sedeId}>
                  {s.nombre}
                </option>
              ))}
            </select>
          )}
        </Campo>
        <Campo etiqueta="Cajero" ayuda="Elija un cajero de esta página o escriba su identificador.">
          {(props) => (
            <input
              {...props}
              className="control"
              list="cajeros"
              value={borrador.cajeroId}
              onChange={(e) => cambiar('cajeroId', e.target.value)}
            />
          )}
        </Campo>
        <datalist id="cajeros">
          {Array.from(cajeros, ([id, nombre]) => (
            <option key={id} value={id}>
              {nombre}
            </option>
          ))}
        </datalist>
        <Button type="submit">Buscar arqueos</Button>
      </form>
      {sedes.error && (
        <ErrorDeCarga
          titulo="No se pudieron cargar las sedes"
          mensaje={sedes.error}
          onReintentar={sedes.recargar}
        />
      )}
      {error ? (
        <ErrorDeCarga mensaje={error} onReintentar={recargar} />
      ) : !datos ? (
        <Cargando />
      ) : datos.items.length === 0 ? (
        <Vacio titulo="No hay sesiones para estos filtros" />
      ) : (
        <>
          <div className={tabla.envoltura}>
            <table className={tabla.tabla} aria-label="Sesiones de caja">
              <thead>
                <tr>
                  <th>Cajero</th>
                  <th>Sede</th>
                  <th>Estado</th>
                  <th>Apertura</th>
                  <th>Cierre</th>
                  <th>Base</th>
                  <th>Esperado</th>
                  <th>Contado</th>
                  <th>Diferencia</th>
                  <th>Observaciones</th>
                  <th>Totales</th>
                </tr>
              </thead>
              <tbody>
                {datos.items.map((s) => (
                  <tr key={s.sesionCajaId}>
                    <td>{s.cajeroNombre}</td>
                    <td>{nombres.get(s.sedeId) ?? s.sedeId}</td>
                    <td>{s.estado === 'ABIERTA' ? 'Abierta' : 'Cerrada'}</td>
                    <td>{formatearFechaHora(s.abiertaEn, sesion?.zonaHoraria)}</td>
                    <td>
                      {s.cerradaEn ? formatearFechaHora(s.cerradaEn, sesion?.zonaHoraria) : '—'}
                    </td>
                    <td>{dinero(s.baseInicial)}</td>
                    <td>{dinero(s.efectivoEsperado)}</td>
                    <td>{dinero(s.efectivoContado)}</td>
                    <td>{dinero(s.diferencia)}</td>
                    <td>{s.observaciones || '—'}</td>
                    <td>
                      {s.totalesPorMedio ? (
                        <details>
                          <summary>Ver por medio</summary>
                          <TotalesCaja totales={s.totalesPorMedio} />
                        </details>
                      ) : (
                        '—'
                      )}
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
