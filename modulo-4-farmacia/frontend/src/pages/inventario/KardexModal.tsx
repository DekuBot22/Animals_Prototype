// Feature M4-004
// Kardex de un producto en la sede activa: cada entrada, salida y ajuste con su origen, la cantidad y el
// saldo del lote. Rango de fechas (máximo un año) y lote opcional. Por defecto, desde el primer día del
// mes hasta hoy, en la zona horaria de la clínica.
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { consultarKardex, type MovimientoDeKardexApi, type Pagina } from '../../api/existencias';
import type { ExistenciaApi } from '../../api/existencias';
import { mensajeDe } from '../../api/http';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Modal } from '../../components/ui/Modal';
import pantalla from '../../components/ui/Pantalla.module.css';
import { Paginacion } from '../../components/ui/Paginacion';
import tabla from '../../components/ui/Tabla.module.css';
import { zonaUsable, formatearFechaHora } from '../../lib/fechas';
import styles from './ConsultarExistenciasYKardex.module.css';
import { cantidadConSigno, etiquetaDeTipo, hoyEnZona, nombreDeLote } from './existencias-etiquetas';

const TAMANO_PAGINA = 20;

interface Props {
  producto: ExistenciaApi;
  zonaHoraria?: string | null;
  onCerrar(): void;
}

export function KardexModal({ producto, zonaHoraria, onCerrar }: Props) {
  const { sesion } = useAuth();
  const zona = zonaUsable(zonaHoraria);
  const hoy = hoyEnZona(zona);
  const [desde, setDesde] = useState(`${hoy.slice(0, 8)}01`);
  const [hasta, setHasta] = useState(hoy);
  const [loteId, setLoteId] = useState('');
  const [filtro, setFiltro] = useState({ desde: `${hoy.slice(0, 8)}01`, hasta: hoy, loteId: '' });
  const [pagina, setPagina] = useState(1);
  const [datos, setDatos] = useState<Pagina<MovimientoDeKardexApi> | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const ultima = useRef(0);

  const cargar = useCallback(async () => {
    const numero = ++ultima.current;
    setErrorCarga(null);
    try {
      const r = await consultarKardex({
        productoId: producto.productoId,
        ...filtro,
        pagina,
        tamanoPagina: TAMANO_PAGINA,
      });
      if (numero === ultima.current) setDatos(r);
    } catch (causa) {
      if (numero === ultima.current) {
        setDatos(null);
        setErrorCarga(mensajeDe(causa));
      }
    }
  }, [producto.productoId, filtro, pagina]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  function aplicar(evento: FormEvent) {
    evento.preventDefault();
    setPagina(1);
    setDatos(null);
    setFiltro({ desde: desde.trim(), hasta: hasta.trim(), loteId });
  }

  function quien(m: MovimientoDeKardexApi): string {
    if (m.registradoPor === null) return 'Sistema';
    return m.registradoPor === sesion?.usuarioId ? 'Usted' : 'Otro usuario';
  }

  return (
    <Modal
      titulo={`Kardex de ${producto.nombre}`}
      descripcion={`${producto.codigo} · movimientos de la sede activa`}
      ancho="ancho"
      onCerrar={onCerrar}
      acciones={<Button onClick={onCerrar}>Cerrar</Button>}
    >
      <form
        className={pantalla.filtros}
        onSubmit={aplicar}
        role="search"
        aria-label="Filtros del kardex"
      >
        <Campo etiqueta="Desde" ayuda="AAAA-MM-DD">
          {(props) => (
            <input
              {...props}
              className="control"
              value={desde}
              onChange={(e) => setDesde(e.target.value)}
            />
          )}
        </Campo>
        <Campo etiqueta="Hasta" ayuda="AAAA-MM-DD, máximo un año">
          {(props) => (
            <input
              {...props}
              className="control"
              value={hasta}
              onChange={(e) => setHasta(e.target.value)}
            />
          )}
        </Campo>
        <Campo etiqueta="Lote">
          {(props) => (
            <select
              {...props}
              className="control"
              value={loteId}
              onChange={(e) => setLoteId(e.target.value)}
            >
              <option value="">Todos los lotes</option>
              {producto.lotes.map((l) => (
                <option key={l.loteId} value={l.loteId}>
                  {nombreDeLote(l.codigoLote)}
                </option>
              ))}
            </select>
          )}
        </Campo>
        <Button type="submit" variant="secondary">
          Consultar
        </Button>
      </form>

      {errorCarga ? (
        <ErrorDeCarga
          titulo="No se pudo consultar el kardex"
          mensaje={errorCarga}
          onReintentar={() => void cargar()}
        />
      ) : !datos ? (
        <Cargando texto="Cargando kardex…" />
      ) : datos.total === 0 ? (
        <Vacio
          titulo="Sin movimientos en ese rango"
          descripcion="Pruebe con otras fechas u otro lote."
        />
      ) : (
        <>
          <div className={tabla.envoltura}>
            <table className={tabla.tabla} aria-label="Movimientos del kardex">
              <thead>
                <tr>
                  <th scope="col">Fecha y hora</th>
                  <th scope="col">Tipo</th>
                  <th scope="col">Origen</th>
                  <th scope="col">Lote</th>
                  <th scope="col">Cantidad</th>
                  <th scope="col">Saldo del lote</th>
                  <th scope="col">Usuario</th>
                </tr>
              </thead>
              <tbody>
                {datos.items.map((m) => (
                  <tr key={m.movimientoId}>
                    <td>{formatearFechaHora(m.ocurridoEn, zona)}</td>
                    <td>{etiquetaDeTipo(m.tipo)}</td>
                    <td>{m.referencia ?? '—'}</td>
                    <td>{nombreDeLote(m.codigoLote)}</td>
                    <td className={styles.numero}>{cantidadConSigno(m.cantidad)}</td>
                    <td className={styles.numero}>{cantidadConSigno(m.saldoLote)}</td>
                    <td>{quien(m)}</td>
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
    </Modal>
  );
}
