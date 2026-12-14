// Feature M0-002
// Pantalla «Clínicas suscritas» (/admin/clinicas), solo SUPERADMIN: lista, registra, suspende,
// reactiva y cambia el plan de las clínicas.
import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  cambiarEstadoClinica,
  cambiarPlanClinica,
  ClinicaRegistrada,
  detalleClinica,
  DetalleClinica,
  listarClinicas,
  Pagina,
  registrarClinica,
  ResumenClinica,
} from '../../api/clinicas';
import { ErrorApi, mensajeDe } from '../../api/http';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { ContrasenaTemporal } from '../../components/ui/ContrasenaTemporal';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Modal } from '../../components/ui/Modal';
import { Notice } from '../../components/ui/Notice';
import { Paginacion } from '../../components/ui/Paginacion';
import { Pill } from '../../components/ui/Pill';
import pantalla from '../../components/ui/Pantalla.module.css';
import tabla from '../../components/ui/Tabla.module.css';
import { erroresPorCampo } from '../../lib/errores';
import { formatearFechaHora } from '../../lib/fechas';
import { ETIQUETA_PLAN, etiquetaPlan, Plan, PLANES } from '../../lib/planes';
import {
  aTextoOpcional,
  esCorreoValido,
  esZonaHorariaValida,
  zonasHorarias,
} from '../../lib/validaciones';

const TAMANO = 20;

export function RegistrarClinicaYSuscripcionPage() {
  const [q, setQ] = useState('');
  const [estado, setEstado] = useState('');
  const [filtro, setFiltro] = useState({ q: '', estado: '', pagina: 1 });
  const [datos, setDatos] = useState<Pagina<ResumenClinica> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [version, setVersion] = useState(0);
  const [registrando, setRegistrando] = useState(false);
  const [detalleId, setDetalleId] = useState<string | null>(null);
  const [registrada, setRegistrada] = useState<ClinicaRegistrada | null>(null);

  const recargar = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let activo = true;
    setCargando(true);
    setError(null);
    listarClinicas({ ...filtro, tamanoPagina: TAMANO })
      .then((r) => activo && setDatos(r))
      .catch((e) => activo && setError(mensajeDe(e)))
      .finally(() => activo && setCargando(false));
    return () => {
      activo = false;
    };
  }, [filtro, version]);

  function buscar(e: FormEvent) {
    e.preventDefault();
    setFiltro({ q: q.trim(), estado, pagina: 1 });
  }

  return (
    <div className={pantalla.pagina}>
      <div className={pantalla.cabecera}>
        <h1 className={pantalla.titulo}>Clínicas suscritas</h1>
        <Button onClick={() => setRegistrando(true)}>Registrar clínica</Button>
      </div>

      {registrada && (
        <>
          <Notice
            variant="success"
            title="Clínica registrada"
            description="Se crearon la clínica, su primera sede y su administrador."
          />
          <ContrasenaTemporal
            titulo="Contraseña temporal del administrador"
            correo={registrada.administrador.email}
            contrasena={registrada.administrador.contrasenaTemporal}
          />
          <div>
            <Button variant="secondary" onClick={() => setRegistrada(null)}>
              Ya la copié, ocultar
            </Button>
          </div>
        </>
      )}

      <form className={pantalla.filtros} onSubmit={buscar} role="search">
        <Campo etiqueta="Buscar">
          {(p) => (
            <input
              {...p}
              className="control"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Nombre o NIT"
            />
          )}
        </Campo>
        <Campo etiqueta="Estado">
          {(p) => (
            <select
              {...p}
              className="control"
              value={estado}
              onChange={(e) => setEstado(e.target.value)}
            >
              <option value="">Todas</option>
              <option value="ACTIVA">Activa</option>
              <option value="SUSPENDIDA">Suspendida</option>
            </select>
          )}
        </Campo>
        <Button type="submit" variant="secondary">
          Buscar
        </Button>
      </form>

      {cargando && <Cargando texto="Cargando clínicas…" />}
      {!cargando && error && <ErrorDeCarga mensaje={error} onReintentar={recargar} />}
      {!cargando && !error && datos && datos.items.length === 0 && (
        <Vacio
          titulo="No hay clínicas para mostrar"
          descripcion={
            filtro.q || filtro.estado
              ? 'Ninguna clínica coincide con la búsqueda.'
              : 'Registre la primera clínica suscrita.'
          }
        />
      )}
      {!cargando && !error && datos && datos.items.length > 0 && (
        <>
          <div className={tabla.envoltura}>
            <table className={tabla.tabla}>
              <thead>
                <tr>
                  <th scope="col">Clínica</th>
                  <th scope="col">NIT</th>
                  <th scope="col">Plan</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Sedes</th>
                  <th scope="col">Usuarios activos</th>
                  <th scope="col">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {datos.items.map((c) => (
                  <tr key={c.clinicaId}>
                    <td>{c.nombreComercial}</td>
                    <td>{c.nit}</td>
                    <td>{etiquetaPlan(c.plan)}</td>
                    <td>
                      <Pill
                        label={c.estado === 'ACTIVA' ? 'Activa' : 'Suspendida'}
                        variant={c.estado === 'ACTIVA' ? 'success' : 'warning'}
                      />
                    </td>
                    <td>{c.sedes}</td>
                    <td>{c.usuariosActivos}</td>
                    <td>
                      <Button
                        variant="secondary"
                        aria-label={`Gestionar ${c.nombreComercial}`}
                        onClick={() => setDetalleId(c.clinicaId)}
                      >
                        Gestionar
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
            onCambiar={(pagina) => setFiltro({ ...filtro, pagina })}
          />
        </>
      )}

      {registrando && (
        <FormularioRegistro
          onCerrar={() => setRegistrando(false)}
          onRegistrada={(r) => {
            setRegistrando(false);
            setRegistrada(r);
            recargar();
          }}
        />
      )}
      {detalleId && (
        <DetalleModal id={detalleId} onCerrar={() => setDetalleId(null)} onCambio={recargar} />
      )}
    </div>
  );
}

function FormularioRegistro({
  onCerrar,
  onRegistrada,
}: {
  onCerrar(): void;
  onRegistrada(r: ClinicaRegistrada): void;
}) {
  const [v, setV] = useState({
    razonSocial: '',
    nombreComercial: '',
    nit: '',
    zonaHoraria: '',
    plan: 'BASICO' as Plan,
    sedeNombre: '',
    sedeDireccion: '',
    sedeCiudad: '',
    sedeTelefono: '',
    adminNombre: '',
    adminEmail: '',
  });
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const cambia = (k: keyof typeof v) => (e: { target: { value: string } }) =>
    setV({ ...v, [k]: e.target.value });

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const l: Record<string, string> = {};
    if (!v.razonSocial.trim()) l.razonSocial = 'Escriba la razón social.';
    if (!v.nombreComercial.trim()) l.nombreComercial = 'Escriba el nombre comercial.';
    if (!v.nit.trim()) l.nit = 'Escriba el NIT.';
    if (v.zonaHoraria.trim() && !esZonaHorariaValida(v.zonaHoraria))
      l.zonaHoraria = 'La zona horaria no es una zona IANA válida.';
    if (!v.sedeNombre.trim()) l['primeraSede.nombre'] = 'Escriba el nombre de la primera sede.';
    if (!v.adminNombre.trim()) l['administrador.nombre'] = 'Escriba el nombre del administrador.';
    if (!esCorreoValido(v.adminEmail)) l['administrador.email'] = 'Escriba un correo válido.';
    setErrores(l);
    if (Object.keys(l).length) return;

    setEnviando(true);
    try {
      const r = await registrarClinica({
        razonSocial: v.razonSocial.trim(),
        nombreComercial: v.nombreComercial.trim(),
        nit: v.nit.trim(),
        zonaHoraria: aTextoOpcional(v.zonaHoraria),
        plan: v.plan,
        primeraSede: {
          nombre: v.sedeNombre.trim(),
          direccion: aTextoOpcional(v.sedeDireccion),
          ciudad: aTextoOpcional(v.sedeCiudad),
          telefono: aTextoOpcional(v.sedeTelefono),
        },
        administrador: { nombre: v.adminNombre.trim(), email: v.adminEmail.trim() },
      });
      onRegistrada(r);
    } catch (causa) {
      setErrores(erroresPorCampo(causa));
      setError(mensajeDe(causa));
    } finally {
      setEnviando(false);
    }
  }

  const texto = (
    k: keyof typeof v,
    etiqueta: string,
    campo: string,
    extra: { obligatorio?: boolean; ayuda?: string; lista?: string } = {},
  ) => (
    <Campo
      etiqueta={etiqueta}
      error={errores[campo]}
      obligatorio={extra.obligatorio}
      ayuda={extra.ayuda}
    >
      {(p) => (
        <input {...p} className="control" value={v[k]} onChange={cambia(k)} list={extra.lista} />
      )}
    </Campo>
  );

  return (
    <Modal
      titulo="Registrar clínica"
      descripcion="Se crean la clínica, su primera sede y su administrador a la vez."
      ancho="ancho"
      onCerrar={onCerrar}
    >
      <form className={pantalla.formulario} onSubmit={enviar} noValidate>
        <div className={pantalla.rejilla}>
          {texto('razonSocial', 'Razón social', 'razonSocial', { obligatorio: true })}
          {texto('nombreComercial', 'Nombre comercial', 'nombreComercial', { obligatorio: true })}
          {texto('nit', 'NIT', 'nit', { obligatorio: true })}
          <Campo etiqueta="Plan" obligatorio>
            {(p) => (
              <select {...p} className="control" value={v.plan} onChange={cambia('plan')}>
                {PLANES.map((x) => (
                  <option key={x} value={x}>
                    {ETIQUETA_PLAN[x]}
                  </option>
                ))}
              </select>
            )}
          </Campo>
          {texto('zonaHoraria', 'Zona horaria', 'zonaHoraria', {
            ayuda: 'Opcional. Si se deja vacía: America/Bogota.',
            lista: 'zonas-iana',
          })}
        </div>
        <datalist id="zonas-iana">
          {zonasHorarias().map((z) => (
            <option key={z} value={z} />
          ))}
        </datalist>
        <fieldset className={pantalla.grupo}>
          <legend>Primera sede</legend>
          <div className={pantalla.rejilla}>
            {texto('sedeNombre', 'Nombre de la sede', 'primeraSede.nombre', { obligatorio: true })}
            {texto('sedeDireccion', 'Dirección', 'primeraSede.direccion')}
            {texto('sedeCiudad', 'Ciudad', 'primeraSede.ciudad')}
            {texto('sedeTelefono', 'Teléfono', 'primeraSede.telefono')}
          </div>
        </fieldset>
        <fieldset className={pantalla.grupo}>
          <legend>Primer administrador</legend>
          <div className={pantalla.rejilla}>
            {texto('adminNombre', 'Nombre del administrador', 'administrador.nombre', {
              obligatorio: true,
            })}
            {texto('adminEmail', 'Correo del administrador', 'administrador.email', {
              obligatorio: true,
            })}
          </div>
        </fieldset>
        {error && (
          <Notice variant="danger" title="No se pudo registrar la clínica" description={error} />
        )}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Button variant="secondary" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button type="submit" disabled={enviando}>
            {enviando ? 'Registrando…' : 'Registrar'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function DetalleModal({
  id,
  onCerrar,
  onCambio,
}: {
  id: string;
  onCerrar(): void;
  onCambio(): void;
}) {
  const [detalle, setDetalle] = useState<DetalleClinica | null>(null);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [motivo, setMotivo] = useState('');
  const [errorMotivo, setErrorMotivo] = useState<string | undefined>();
  const [plan, setPlan] = useState<Plan>('BASICO');
  const [ocupado, setOcupado] = useState(false);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let activo = true;
    setCargando(true);
    setErrorCarga(null);
    detalleClinica(id)
      .then((d) => {
        if (!activo) return;
        setDetalle(d);
        if (d.plan) setPlan(d.plan);
      })
      .catch((e) => activo && setErrorCarga(mensajeDe(e)))
      .finally(() => activo && setCargando(false));
    return () => {
      activo = false;
    };
  }, [id, intento]);

  // Ante VERSION_EN_CONFLICTO se muestra el mensaje del backend y se recarga el detalle.
  async function ejecutar(accion: () => Promise<unknown>, exito: string) {
    setError(null);
    setOk(null);
    setOcupado(true);
    try {
      await accion();
      setOk(exito);
      setMotivo('');
      onCambio();
      setIntento((n) => n + 1);
    } catch (causa) {
      setError(mensajeDe(causa));
      if (causa instanceof ErrorApi && causa.esConflictoDeVersion) {
        setIntento((n) => n + 1);
        onCambio();
      }
    } finally {
      setOcupado(false);
    }
  }

  const suspendida = detalle?.estado === 'SUSPENDIDA';

  function suspender() {
    if (!motivo.trim()) {
      setErrorMotivo('Escriba el motivo de la suspensión.');
      return;
    }
    setErrorMotivo(undefined);
    void ejecutar(
      () =>
        cambiarEstadoClinica(id, {
          estado: 'SUSPENDIDA',
          motivo: motivo.trim(),
          version: detalle!.version,
        }),
      'Clínica suspendida.',
    );
  }

  return (
    <Modal
      titulo={detalle?.nombreComercial ?? 'Clínica'}
      descripcion="Detalle y suscripción de la clínica."
      ancho="ancho"
      onCerrar={onCerrar}
      acciones={
        <Button variant="secondary" onClick={onCerrar}>
          Cerrar
        </Button>
      }
    >
      {cargando && <Cargando texto="Cargando detalle…" />}
      {!cargando && errorCarga && (
        <ErrorDeCarga mensaje={errorCarga} onReintentar={() => setIntento((n) => n + 1)} />
      )}
      {!cargando && detalle && (
        <>
          <dl className={pantalla.datos}>
            {detalle.razonSocial && (
              <>
                <dt>Razón social</dt>
                <dd>{detalle.razonSocial}</dd>
              </>
            )}
            {detalle.nit && (
              <>
                <dt>NIT</dt>
                <dd>{detalle.nit}</dd>
              </>
            )}
            {detalle.zonaHoraria && (
              <>
                <dt>Zona horaria</dt>
                <dd>{detalle.zonaHoraria}</dd>
              </>
            )}
            {detalle.plan && (
              <>
                <dt>Plan</dt>
                <dd>{etiquetaPlan(detalle.plan)}</dd>
              </>
            )}
            {detalle.estado && (
              <>
                <dt>Estado</dt>
                <dd>{suspendida ? 'Suspendida' : 'Activa'}</dd>
              </>
            )}
            {detalle.motivoSuspension && (
              <>
                <dt>Motivo de suspensión</dt>
                <dd>{detalle.motivoSuspension}</dd>
              </>
            )}
            {detalle.creadoEn && (
              <>
                <dt>Registrada</dt>
                <dd>{formatearFechaHora(detalle.creadoEn, detalle.zonaHoraria)}</dd>
              </>
            )}
            {detalle.actualizadoEn && (
              <>
                <dt>Última modificación</dt>
                <dd>{formatearFechaHora(detalle.actualizadoEn, detalle.zonaHoraria)}</dd>
              </>
            )}
          </dl>
          {ok && <Notice variant="success" title={ok} />}
          {error && (
            <Notice
              variant="danger"
              title="No se pudo completar la operación"
              description={error}
            />
          )}

          <div className={pantalla.bloque}>
            <h3 className={pantalla.subtitulo}>Suscripción</h3>
            {suspendida ? (
              <div>
                <Button
                  disabled={ocupado}
                  onClick={() =>
                    void ejecutar(
                      () =>
                        cambiarEstadoClinica(id, { estado: 'ACTIVA', version: detalle.version }),
                      'Clínica reactivada.',
                    )
                  }
                >
                  Reactivar clínica
                </Button>
              </div>
            ) : (
              <>
                <Campo etiqueta="Motivo de la suspensión" error={errorMotivo}>
                  {(p) => (
                    <input
                      {...p}
                      className="control"
                      value={motivo}
                      onChange={(e) => setMotivo(e.target.value)}
                    />
                  )}
                </Campo>
                <div>
                  <Button variant="danger" disabled={ocupado} onClick={suspender}>
                    Suspender clínica
                  </Button>
                </div>
              </>
            )}
          </div>

          <div className={pantalla.bloque}>
            <h3 className={pantalla.subtitulo}>Plan</h3>
            <Campo etiqueta="Plan de la clínica">
              {(p) => (
                <select
                  {...p}
                  className="control"
                  value={plan}
                  onChange={(e) => setPlan(e.target.value as Plan)}
                >
                  {PLANES.map((x) => (
                    <option key={x} value={x}>
                      {ETIQUETA_PLAN[x]}
                    </option>
                  ))}
                </select>
              )}
            </Campo>
            <div>
              <Button
                variant="secondary"
                disabled={ocupado || plan === detalle.plan}
                onClick={() =>
                  void ejecutar(
                    () => cambiarPlanClinica(id, { plan, version: detalle.version }),
                    'Plan actualizado.',
                  )
                }
              >
                Cambiar plan
              </Button>
            </div>
          </div>
        </>
      )}
    </Modal>
  );
}
