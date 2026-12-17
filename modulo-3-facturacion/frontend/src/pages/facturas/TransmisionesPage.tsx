// Feature M3-013
import { useRef, useState, type FormEvent } from 'react';
import {
  listarTransmisiones,
  reintentarTransmision,
  type FiltroTransmisiones,
} from '../../api/transmisiones';
import { mensajeDe } from '../../api/http';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Notice } from '../../components/ui/Notice';
import { Paginacion } from '../../components/ui/Paginacion';
import { Pill } from '../../components/ui/Pill';
import styles from '../../components/ui/Pantalla.module.css';
import tabla from '../../components/ui/Tabla.module.css';
import { formatearFechaHora } from '../../lib/fechas';
import { ETIQUETA_ESTADO, VARIANTE_ESTADO } from './estadosTransmision';
import { usarCarga } from './usarCarga';

const inicial: FiltroTransmisiones = { estado: '', desde: '', hasta: '' };
const DOCUMENTOS: Record<string, string> = { FACTURA: 'Factura', NOTA_CREDITO: 'Nota crédito' };

export function TransmisionesPage() {
  const { sesion } = useAuth();
  const [borrador, setBorrador] = useState(inicial);
  const [filtro, setFiltro] = useState(inicial);
  const [pagina, setPagina] = useState(1);
  const [fallo, setFallo] = useState('');
  const [aviso, setAviso] = useState('');
  // Transmisiones con un reintento en curso: un doble clic no manda dos peticiones.
  const [enCurso, setEnCurso] = useState<string[]>([]);
  const enviadas = useRef(new Set<string>());
  const { datos, error, recargar } = usarCarga(
    () => listarTransmisiones(filtro, pagina),
    [filtro, pagina],
  );
  const cambiar = (campo: keyof FiltroTransmisiones, valor: string) =>
    setBorrador((actual) => ({ ...actual, [campo]: valor }));

  function buscar(evento: FormEvent) {
    evento.preventDefault();
    setPagina(1);
    setFiltro({ ...borrador });
  }
  async function reintentar(transmisionId: string, numero: string) {
    if (enviadas.current.has(transmisionId)) return;
    enviadas.current.add(transmisionId);
    setEnCurso([...enviadas.current]);
    setFallo('');
    setAviso('');
    try {
      await reintentarTransmision(transmisionId);
      setAviso('La transmisión de ' + numero + ' volvió a pendiente.');
    } catch (causa) {
      setFallo(mensajeDe(causa));
    } finally {
      enviadas.current.delete(transmisionId);
      setEnCurso([...enviadas.current]);
    }
    recargar();
  }

  return (
    <div className={styles.pagina}>
      <h1 className={styles.titulo}>Transmisiones electrónicas</h1>
      <form onSubmit={buscar} className={styles.filtros} role="search">
        <Campo etiqueta="Estado">
          {(props) => (
            <select
              {...props}
              className="control"
              value={borrador.estado}
              onChange={(e) => cambiar('estado', e.target.value)}
            >
              <option value="">Todos</option>
              {Object.entries(ETIQUETA_ESTADO).map(([valor, texto]) => (
                <option key={valor} value={valor}>
                  {texto}
                </option>
              ))}
            </select>
          )}
        </Campo>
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
        <Button type="submit">Buscar transmisiones</Button>
      </form>
      {aviso && <Notice variant="success" title={aviso} />}
      {fallo && <Notice variant="danger" title="No se pudo reintentar" description={fallo} />}
      {error ? (
        <ErrorDeCarga mensaje={error} onReintentar={recargar} />
      ) : !datos ? (
        <Cargando />
      ) : datos.items.length === 0 ? (
        <Vacio titulo="No hay transmisiones con esos filtros" />
      ) : (
        <>
          <div className={tabla.envoltura}>
            <table className={tabla.tabla} aria-label="Transmisiones">
              <thead>
                <tr>
                  <th>Documento</th>
                  <th>Estado</th>
                  <th>Reintentos</th>
                  <th>Próximo envío</th>
                  <th>Mensajes</th>
                  <th>Creada</th>
                  <th>Aceptada</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {datos.items.map((t) => (
                  <tr key={t.transmisionId}>
                    <td>
                      {DOCUMENTOS[t.tipoDocumento] ?? t.tipoDocumento} {t.numero}
                    </td>
                    <td>
                      <Pill
                        label={ETIQUETA_ESTADO[t.estado] ?? t.estado}
                        variant={VARIANTE_ESTADO[t.estado] ?? 'neutral'}
                      />
                    </td>
                    <td>{t.intentos}</td>
                    <td>
                      {t.proximoIntentoEn
                        ? formatearFechaHora(t.proximoIntentoEn, sesion?.zonaHoraria)
                        : '—'}
                    </td>
                    <td>{t.mensajes.length ? t.mensajes.join(' · ') : '—'}</td>
                    <td>{formatearFechaHora(t.creadaEn, sesion?.zonaHoraria)}</td>
                    <td>
                      {t.aceptadaEn ? formatearFechaHora(t.aceptadaEn, sesion?.zonaHoraria) : '—'}
                    </td>
                    <td>
                      {t.estado === 'FALLIDA' && (
                        <Button
                          variant="secondary"
                          aria-label={'Reintentar la transmisión de ' + t.numero}
                          disabled={enCurso.includes(t.transmisionId)}
                          onClick={() => reintentar(t.transmisionId, t.numero)}
                        >
                          Reintentar
                        </Button>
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
