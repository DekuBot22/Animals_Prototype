// Feature M4-011
// Pantalla «Alertas» (/inventario/alertas): el auxiliar de farmacia (y el administrador) ve qué falta
// (stock bajo), qué está negativo, qué se vence y qué ya venció en la sede activa. Las alertas se
// calculan en el momento: desaparecen solas al corregir su causa y no hay nada que «cerrar». Desde aquí
// se ajusta un lote negativo o se da de baja uno vencido con la ventana de ajuste de M4-005 (el lote
// llega preseleccionado). El administrador también cambia los días de aviso de vencimiento (1 a 365).
// Se vuelve a cargar sola al cambiar la sede activa, sin recargar la página.
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  avisarCambioDeAlertas,
  cambiarConfiguracionDeAlertas,
  consultarConfiguracionDeAlertas,
  listarAlertas,
  TIPOS_DE_ALERTA,
  type AlertaApi,
  type ConfiguracionDeAlertasApi,
  type TipoDeAlerta,
} from '../../api/alertas';
import type { LoteParaAjusteApi } from '../../api/ajustes';
import { ErrorApi, mensajeDe } from '../../api/http';
import { useAuth } from '../../auth/AuthContext';
import { leerSedeActiva, useSedeActiva } from '../../auth/sedeActiva';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Card } from '../../components/ui/Card';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Notice } from '../../components/ui/Notice';
import pantalla from '../../components/ui/Pantalla.module.css';
import { Pill } from '../../components/ui/Pill';
import tabla from '../../components/ui/Tabla.module.css';
import { erroresPorCampo } from '../../lib/errores';
import { ETIQUETA_UNIDAD } from '../catalogo/productos-etiquetas';
import type { Unidad } from '../../api/productos';
import styles from './ConsultarAlertasDeStockYVencimiento.module.css';
import {
  cantidadDeAlerta,
  detalleDeAlerta,
  ETIQUETA_TIPO_DE_ALERTA,
  VARIANTE_DE_ALERTA,
} from './alertas-etiquetas';
import { nombreDeLote } from './existencias-etiquetas';
import { RegistrarAjusteDeInventario } from './RegistrarAjusteDeInventario';

type Filtro = TipoDeAlerta | 'TODAS';

const MENSAJE_DIAS = 'Debe ser un número entero de 1 a 365.';

export function ConsultarAlertasDeStockYVencimientoPage() {
  const { sesion } = useAuth();
  const sedeId = useSedeActiva();
  const esAdministrador = sesion?.roles.includes('ADMIN_CLINICA') ?? false;
  const [alertas, setAlertas] = useState<AlertaApi[] | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Filtro>('TODAS');
  const [ajuste, setAjuste] = useState<{
    alerta: AlertaApi;
    lote: LoteParaAjusteApi;
    sedeId: string | null;
  } | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  // Una respuesta que llega tarde, de una sede que ya no es la activa, no pisa a la actual.
  const ultima = useRef(0);

  const cargar = useCallback(async () => {
    const sedeConsultada = leerSedeActiva();
    if (!sedeConsultada) return;
    const numero = ++ultima.current;
    const vigente = () => numero === ultima.current && sedeConsultada === leerSedeActiva();
    setErrorCarga(null);
    try {
      const respuesta = await listarAlertas();
      if (vigente()) setAlertas(respuesta.items);
    } catch (causa) {
      if (vigente()) setErrorCarga(mensajeDe(causa));
    }
  }, []);

  useEffect(() => {
    setAlertas(null);
    setErrorCarga(null);
    setAjuste(null);
    setAviso(null);
    void cargar();
    return () => {
      ultima.current += 1;
    };
  }, [cargar, sedeId]);

  const cuenta = (tipo: TipoDeAlerta) => (alertas ?? []).filter((a) => a.tipo === tipo).length;
  const visibles = (alertas ?? []).filter((a) => filtro === 'TODAS' || a.tipo === filtro);
  const ajusteAbierto = ajuste && ajuste.sedeId === sedeId ? ajuste : null;

  function abrirAjuste(alerta: AlertaApi) {
    if (!alerta.lote) return;
    setAviso(null);
    setAjuste({
      alerta,
      sedeId,
      lote: {
        loteId: alerta.lote.loteId,
        codigoLote: alerta.lote.codigoLote,
        fechaVencimiento: alerta.fechaVencimiento ?? null,
        cantidadDisponible: alerta.cantidad,
        vencido: alerta.tipo === 'VENCIDO',
        negativo: alerta.tipo === 'EXISTENCIA_NEGATIVA',
      },
    });
  }

  async function ajustado(mensaje: string) {
    if (sedeId !== leerSedeActiva()) return;
    setAjuste((actual) => (actual === ajusteAbierto ? null : actual));
    setAviso(mensaje);
    avisarCambioDeAlertas();
    await cargar();
  }

  return (
    <div className={pantalla.pagina}>
      <div className={pantalla.cabecera}>
        <div>
          <h1 className={pantalla.titulo}>Alertas</h1>
          <p className={tabla.secundario}>
            Lo que necesita atención en la sede activa. Las alertas se calculan en el momento y
            desaparecen solas cuando se corrige su causa.
          </p>
        </div>
      </div>

      {aviso && <Notice variant="success" title={aviso} />}

      {esAdministrador && (
        <DiasDeAviso
          alCambiar={async (mensaje) => {
            setAviso(mensaje ?? null);
            avisarCambioDeAlertas();
            await cargar();
          }}
        />
      )}

      {errorCarga ? (
        <ErrorDeCarga
          titulo="No se pudieron cargar las alertas"
          mensaje={errorCarga}
          onReintentar={() => void cargar()}
        />
      ) : !alertas ? (
        <Cargando texto="Cargando alertas…" />
      ) : (
        <>
          <div className={styles.resumen} role="group" aria-label="Filtrar por tipo de alerta">
            <Button
              variant={filtro === 'TODAS' ? 'primary' : 'secondary'}
              aria-pressed={filtro === 'TODAS'}
              onClick={() => setFiltro('TODAS')}
            >
              {`Todas (${alertas.length})`}
            </Button>
            {TIPOS_DE_ALERTA.map((tipo) => (
              <Button
                key={tipo}
                variant={filtro === tipo ? 'primary' : 'secondary'}
                aria-pressed={filtro === tipo}
                onClick={() => setFiltro(tipo)}
              >
                {`${ETIQUETA_TIPO_DE_ALERTA[tipo]} (${cuenta(tipo)})`}
              </Button>
            ))}
          </div>

          {alertas.length === 0 ? (
            <Vacio
              titulo="No hay alertas en esta sede"
              descripcion="Nada está bajo el mínimo, negativo, por vencer ni vencido."
            />
          ) : visibles.length === 0 ? (
            <Vacio
              titulo={`No hay alertas de «${ETIQUETA_TIPO_DE_ALERTA[filtro as TipoDeAlerta]}»`}
              descripcion="Elija otro tipo para ver el resto."
            />
          ) : (
            <Card>
              <div className={tabla.envoltura}>
                <table className={tabla.tabla} aria-label="Alertas de la sede">
                  <thead>
                    <tr>
                      <th scope="col">Alerta</th>
                      <th scope="col">Producto</th>
                      <th scope="col">Lote</th>
                      <th scope="col">Cantidad</th>
                      <th scope="col">Detalle</th>
                      <th scope="col">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibles.map((a) => (
                      <tr key={`${a.tipo}-${a.lote?.loteId ?? a.producto.productoId}`}>
                        <td>
                          <Pill
                            label={ETIQUETA_TIPO_DE_ALERTA[a.tipo]}
                            variant={VARIANTE_DE_ALERTA[a.tipo]}
                          />
                        </td>
                        <td>
                          {a.producto.codigo} · {a.producto.nombre}
                          <div className={tabla.secundario}>
                            {ETIQUETA_UNIDAD[a.producto.unidad as Unidad] ?? a.producto.unidad}
                          </div>
                        </td>
                        <td>
                          {a.lote ? (
                            nombreDeLote(a.lote.codigoLote)
                          ) : (
                            <span className={tabla.secundario}>Todos los lotes</span>
                          )}
                        </td>
                        <td className={styles.numero}>
                          <span
                            className={
                              a.tipo === 'EXISTENCIA_NEGATIVA' ? styles.negativo : undefined
                            }
                          >
                            {cantidadDeAlerta(a)}
                          </span>
                        </td>
                        <td>{detalleDeAlerta(a)}</td>
                        <td>
                          <div className={tabla.acciones}>
                            {a.tipo === 'EXISTENCIA_NEGATIVA' && (
                              <Button
                                variant="secondary"
                                aria-label={`Ajustar lote ${nombreDeLote(a.lote?.codigoLote ?? '')} de ${a.producto.nombre}`}
                                onClick={() => abrirAjuste(a)}
                              >
                                Ajustar
                              </Button>
                            )}
                            {a.tipo === 'VENCIDO' && (
                              <Button
                                variant="secondary"
                                aria-label={`Dar de baja lote ${nombreDeLote(a.lote?.codigoLote ?? '')} de ${a.producto.nombre}`}
                                onClick={() => abrirAjuste(a)}
                              >
                                Dar de baja
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}

      {ajusteAbierto && (
        <RegistrarAjusteDeInventario
          producto={ajusteAbierto.alerta.producto}
          lote={ajusteAbierto.lote}
          darDeBaja={ajusteAbierto.alerta.tipo === 'VENCIDO'}
          onCerrar={() => setAjuste(null)}
          onRegistrado={ajustado}
        />
      )}
    </div>
  );
}

/**
 * Días de aviso de vencimiento de la clínica (FR-003, solo el administrador). Si otra persona los
 * cambió antes (`VERSION_EN_CONFLICTO`), se muestra el aviso y se vuelve a leer el valor vigente.
 */
function DiasDeAviso({ alCambiar }: { alCambiar(mensaje?: string): Promise<void> }) {
  const [configuracion, setConfiguracion] = useState<ConfiguracionDeAlertasApi | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [texto, setTexto] = useState('');
  const [errorDias, setErrorDias] = useState<string | undefined>();
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const leer = useCallback(async () => {
    setErrorCarga(null);
    try {
      const vigente = await consultarConfiguracionDeAlertas();
      setConfiguracion(vigente);
      setTexto(String(vigente.diasAvisoVencimiento));
    } catch (causa) {
      setErrorCarga(mensajeDe(causa));
    }
  }, []);

  useEffect(() => {
    void leer();
  }, [leer]);

  async function guardar(evento: FormEvent) {
    evento.preventDefault();
    if (!configuracion) return;
    setErrorGeneral(null);
    const valor = texto.trim();
    const dias = Number(valor);
    if (!/^\d+$/.test(valor) || dias < 1 || dias > 365) {
      setErrorDias(MENSAJE_DIAS);
      return;
    }
    setErrorDias(undefined);
    setGuardando(true);
    try {
      const guardada = await cambiarConfiguracionDeAlertas(dias, configuracion.version);
      setConfiguracion(guardada);
      setTexto(String(guardada.diasAvisoVencimiento));
      await alCambiar(
        `Días de aviso guardados: los lotes que vencen en ${guardada.diasAvisoVencimiento} días o menos aparecen como «Por vencer».`,
      );
    } catch (causa) {
      if (causa instanceof ErrorApi && causa.esConflictoDeVersion) {
        setErrorGeneral(mensajeDe(causa));
        await leer();
        await alCambiar();
      } else {
        setErrorDias(erroresPorCampo(causa).diasAvisoVencimiento);
        setErrorGeneral(
          causa instanceof ErrorApi ? mensajeDe(causa) : 'No se pudo guardar. Intente de nuevo.',
        );
      }
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Card aria-label="Días de aviso de vencimiento">
      <h2 className={styles.tituloConfiguracion}>Días de aviso de vencimiento</h2>
      <p className={styles.ayudaConfiguracion}>
        Un lote con existencia que vence dentro de estos días aparece como «Por vencer». Aplica a
        toda la clínica.
      </p>
      {errorCarga ? (
        <ErrorDeCarga
          titulo="No se pudieron cargar los días de aviso"
          mensaje={errorCarga}
          onReintentar={() => void leer()}
        />
      ) : !configuracion ? (
        <Cargando texto="Cargando los días de aviso…" />
      ) : (
        <form className={styles.configuracion} onSubmit={guardar} noValidate>
          <Campo etiqueta="Días de aviso" obligatorio error={errorDias} ayuda="De 1 a 365 días.">
            {(props) => (
              <input
                {...props}
                className="control"
                inputMode="numeric"
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
              />
            )}
          </Campo>
          <Button type="submit" disabled={guardando}>
            {guardando ? 'Guardando…' : 'Guardar días'}
          </Button>
          {errorGeneral && (
            <Notice variant="danger" title="No se guardaron los días" description={errorGeneral} />
          )}
        </form>
      )}
    </Card>
  );
}
