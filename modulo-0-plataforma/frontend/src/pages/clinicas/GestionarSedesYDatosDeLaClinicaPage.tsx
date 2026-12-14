// Feature M0-003
// Pantalla «Mi clínica y sedes» (/clinica), solo ADMIN_CLINICA: datos de la clínica (sin NIT ni
// razón social: los cambia el superadministrador) y alta, edición, desactivación y reactivación de sedes.
import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  actualizarClinica,
  cambiarEstadoSede,
  crearSede,
  DatosEditablesClinica,
  editarSede,
  listarSedes,
  obtenerClinica,
  Sede,
} from '../../api/clinica';
import { ErrorApi, mensajeDe } from '../../api/http';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Modal } from '../../components/ui/Modal';
import { Notice } from '../../components/ui/Notice';
import { Pill } from '../../components/ui/Pill';
import { Card } from '../../components/ui/Card';
import pantalla from '../../components/ui/Pantalla.module.css';
import tabla from '../../components/ui/Tabla.module.css';
import { erroresPorCampo } from '../../lib/errores';
import { formatearFechaHora } from '../../lib/fechas';
import { etiquetaPlan, LIMITES_PLAN, Plan } from '../../lib/planes';
import { aTextoOpcional, esZonaHorariaValida, zonasHorarias } from '../../lib/validaciones';

export function GestionarSedesYDatosDeLaClinicaPage() {
  const [clinica, setClinica] = useState<DatosEditablesClinica | null>(null);
  const [sedes, setSedes] = useState<Sede[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [aviso, setAviso] = useState<string | null>(null);
  const [errorSede, setErrorSede] = useState<string | null>(null);
  const [formSede, setFormSede] = useState<{ sede: Sede | null } | null>(null);
  const [aDesactivar, setADesactivar] = useState<Sede | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const [c, s] = await Promise.all([obtenerClinica(), listarSedes()]);
      setClinica(c);
      setSedes(s.items);
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function alternarSede(sede: Sede) {
    setErrorSede(null);
    setAviso(null);
    try {
      await cambiarEstadoSede(sede.sedeId, { activa: !sede.activa, version: sede.version });
      setAviso(sede.activa ? 'Sede desactivada.' : 'Sede reactivada.');
    } catch (e) {
      setErrorSede(mensajeDe(e));
    }
    await cargar();
  }

  const activas = sedes?.filter((s) => s.activa).length ?? 0;
  // El plan es de solo lectura y viene con los datos de la clínica.
  const plan = clinica?.plan ?? null;
  const limite = plan && plan in LIMITES_PLAN ? LIMITES_PLAN[plan as Plan].sedes : null;

  return (
    <div className={pantalla.pagina}>
      <h1 className={pantalla.titulo}>Mi clínica y sedes</h1>
      {cargando && !clinica && <Cargando texto="Cargando clínica…" />}
      {error && <ErrorDeCarga mensaje={error} onReintentar={() => void cargar()} />}

      {clinica && (
        <Card aria-labelledby="titulo-datos">
          <h2 id="titulo-datos" className={pantalla.subtitulo}>
            Datos de la clínica
          </h2>
          {clinica.actualizadoEn && (
            <p className={tabla.secundario}>
              Última modificación: {formatearFechaHora(clinica.actualizadoEn, clinica.zonaHoraria)}
            </p>
          )}
          <FormularioClinica
            clinica={clinica}
            onGuardada={async () => {
              setAviso(
                'Datos guardados. El cambio de zona horaria aplica desde su siguiente sesión.',
              );
              await cargar();
            }}
            onConflicto={cargar}
          />
        </Card>
      )}

      {sedes && (
        <Card aria-labelledby="titulo-sedes">
          <div className={pantalla.cabecera}>
            <div>
              <h2 id="titulo-sedes" className={pantalla.subtitulo}>
                Sedes
              </h2>
              {plan && (
                <p className={tabla.secundario}>
                  Plan {etiquetaPlan(plan)}: {activas}
                  {limite !== null ? ` de ${limite}` : ''} sedes activas
                </p>
              )}
            </div>
            <Button onClick={() => setFormSede({ sede: null })}>Nueva sede</Button>
          </div>
          {aviso && <Notice variant="success" title={aviso} />}
          {errorSede && (
            <Notice
              variant="danger"
              title="No se pudo completar la operación"
              description={errorSede}
            />
          )}
          {sedes.length === 0 ? (
            <Vacio titulo="Aún no hay sedes" descripcion="Cree la primera sede de la clínica." />
          ) : (
            <div className={tabla.envoltura}>
              <table className={tabla.tabla}>
                <thead>
                  <tr>
                    <th scope="col">Sede</th>
                    <th scope="col">Dirección</th>
                    <th scope="col">Ciudad</th>
                    <th scope="col">Teléfono</th>
                    <th scope="col">Estado</th>
                    <th scope="col">Última modificación</th>
                    <th scope="col">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {sedes.map((s) => (
                    <tr key={s.sedeId} className={s.activa ? '' : tabla.inactiva}>
                      <td>{s.nombre}</td>
                      <td>{s.direccion || '—'}</td>
                      <td>{s.ciudad || '—'}</td>
                      <td>{s.telefono || '—'}</td>
                      <td>
                        <Pill
                          label={s.activa ? 'Activa' : 'Inactiva'}
                          variant={s.activa ? 'success' : 'neutral'}
                        />
                      </td>
                      <td>
                        {s.actualizadoEn
                          ? formatearFechaHora(s.actualizadoEn, clinica?.zonaHoraria)
                          : '—'}
                      </td>
                      <td>
                        <div className={tabla.acciones}>
                          <Button
                            variant="secondary"
                            aria-label={`Editar ${s.nombre}`}
                            onClick={() => setFormSede({ sede: s })}
                          >
                            Editar
                          </Button>
                          {s.activa ? (
                            <Button
                              variant="secondary"
                              aria-label={`Desactivar ${s.nombre}`}
                              onClick={() => setADesactivar(s)}
                            >
                              Desactivar
                            </Button>
                          ) : (
                            <Button
                              variant="secondary"
                              aria-label={`Reactivar ${s.nombre}`}
                              onClick={() => void alternarSede(s)}
                            >
                              Reactivar
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {formSede && (
        <FormularioSede
          sede={formSede.sede}
          onCerrar={() => setFormSede(null)}
          onGuardada={async (mensaje) => {
            setFormSede(null);
            setErrorSede(null);
            setAviso(mensaje);
            await cargar();
          }}
          onConflicto={async (mensaje) => {
            setFormSede(null);
            setErrorSede(mensaje);
            await cargar();
          }}
        />
      )}
      {aDesactivar && (
        <Modal
          titulo={`Desactivar ${aDesactivar.nombre}`}
          descripcion="La sede deja de aparecer en las listas operativas; sus datos históricos se conservan."
          onCerrar={() => setADesactivar(null)}
          acciones={
            <>
              <Button variant="secondary" onClick={() => setADesactivar(null)}>
                Cancelar
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  const s = aDesactivar;
                  setADesactivar(null);
                  void alternarSede(s);
                }}
              >
                Desactivar sede
              </Button>
            </>
          }
        />
      )}
    </div>
  );
}

function FormularioClinica({
  clinica,
  onGuardada,
  onConflicto,
}: {
  clinica: DatosEditablesClinica;
  onGuardada(): Promise<void>;
  onConflicto(): Promise<void>;
}) {
  const [v, setV] = useState({
    nombreComercial: clinica.nombreComercial,
    telefono: clinica.telefono ?? '',
    direccion: clinica.direccion ?? '',
    ciudad: clinica.ciudad ?? '',
    zonaHoraria: clinica.zonaHoraria,
  });
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  // Si se recargan los datos (p. ej. tras un conflicto de versión) el formulario toma los vigentes.
  useEffect(() => {
    setV({
      nombreComercial: clinica.nombreComercial,
      telefono: clinica.telefono ?? '',
      direccion: clinica.direccion ?? '',
      ciudad: clinica.ciudad ?? '',
      zonaHoraria: clinica.zonaHoraria,
    });
  }, [clinica]);

  const campo = (
    k: keyof typeof v,
    etiqueta: string,
    extra: { obligatorio?: boolean; lista?: string } = {},
  ) => (
    <Campo etiqueta={etiqueta} error={errores[k]} obligatorio={extra.obligatorio}>
      {(p) => (
        <input
          {...p}
          className="control"
          list={extra.lista}
          value={v[k]}
          onChange={(e) => setV({ ...v, [k]: e.target.value })}
        />
      )}
    </Campo>
  );

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const l: Record<string, string> = {};
    if (!v.nombreComercial.trim()) l.nombreComercial = 'Escriba el nombre comercial.';
    if (!v.zonaHoraria.trim()) l.zonaHoraria = 'Escriba la zona horaria.';
    else if (!esZonaHorariaValida(v.zonaHoraria))
      l.zonaHoraria = 'La zona horaria no es una zona IANA válida.';
    setErrores(l);
    if (Object.keys(l).length) return;
    setEnviando(true);
    try {
      await actualizarClinica({
        nombreComercial: v.nombreComercial.trim(),
        telefono: aTextoOpcional(v.telefono),
        direccion: aTextoOpcional(v.direccion),
        ciudad: aTextoOpcional(v.ciudad),
        zonaHoraria: v.zonaHoraria.trim(),
        version: clinica.version,
      });
      await onGuardada();
    } catch (causa) {
      setErrores(erroresPorCampo(causa));
      setError(mensajeDe(causa));
      if (causa instanceof ErrorApi && causa.esConflictoDeVersion) await onConflicto();
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className={pantalla.formulario} onSubmit={enviar} noValidate>
      <div className={pantalla.rejilla}>
        {campo('nombreComercial', 'Nombre comercial', { obligatorio: true })}
        {campo('telefono', 'Teléfono')}
        {campo('direccion', 'Dirección')}
        {campo('ciudad', 'Ciudad')}
        {campo('zonaHoraria', 'Zona horaria', { obligatorio: true, lista: 'zonas-iana-clinica' })}
      </div>
      <datalist id="zonas-iana-clinica">
        {zonasHorarias().map((z) => (
          <option key={z} value={z} />
        ))}
      </datalist>
      {error && (
        <Notice variant="danger" title="No se pudieron guardar los datos" description={error} />
      )}
      <div>
        <Button type="submit" disabled={enviando}>
          {enviando ? 'Guardando…' : 'Guardar datos'}
        </Button>
      </div>
    </form>
  );
}

function FormularioSede({
  sede,
  onCerrar,
  onGuardada,
  onConflicto,
}: {
  sede: Sede | null;
  onCerrar(): void;
  onGuardada(mensaje: string): Promise<void>;
  onConflicto(mensaje: string): Promise<void>;
}) {
  const [v, setV] = useState({
    nombre: sede?.nombre ?? '',
    direccion: sede?.direccion ?? '',
    ciudad: sede?.ciudad ?? '',
    telefono: sede?.telefono ?? '',
  });
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!v.nombre.trim()) {
      setErrores({ nombre: 'Escriba el nombre de la sede.' });
      return;
    }
    setErrores({});
    setEnviando(true);
    const cuerpo = {
      nombre: v.nombre.trim(),
      direccion: aTextoOpcional(v.direccion),
      ciudad: aTextoOpcional(v.ciudad),
      telefono: aTextoOpcional(v.telefono),
    };
    try {
      if (sede) {
        await editarSede(sede.sedeId, { ...cuerpo, version: sede.version });
        await onGuardada('Sede actualizada.');
      } else {
        await crearSede(cuerpo);
        await onGuardada('Sede creada.');
      }
    } catch (causa) {
      setErrores(erroresPorCampo(causa));
      setError(mensajeDe(causa));
      if (causa instanceof ErrorApi && causa.esConflictoDeVersion) await onConflicto(causa.message);
    } finally {
      setEnviando(false);
    }
  }

  const campo = (k: keyof typeof v, etiqueta: string, obligatorio = false) => (
    <Campo etiqueta={etiqueta} error={errores[k]} obligatorio={obligatorio}>
      {(p) => (
        <input
          {...p}
          className="control"
          value={v[k]}
          onChange={(e) => setV({ ...v, [k]: e.target.value })}
        />
      )}
    </Campo>
  );

  return (
    <Modal titulo={sede ? `Editar ${sede.nombre}` : 'Nueva sede'} onCerrar={onCerrar}>
      <form className={pantalla.formulario} onSubmit={enviar} noValidate>
        {campo('nombre', 'Nombre', true)}
        {campo('direccion', 'Dirección')}
        {campo('ciudad', 'Ciudad')}
        {campo('telefono', 'Teléfono')}
        {error && (
          <Notice variant="danger" title="No se pudo guardar la sede" description={error} />
        )}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Button variant="secondary" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button type="submit" disabled={enviando}>
            {enviando ? 'Guardando…' : 'Guardar sede'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
