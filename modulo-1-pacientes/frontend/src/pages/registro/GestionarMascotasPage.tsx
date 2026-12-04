// Feature M1-004
// Feature M1-005
// Feature M1-015
// Pantalla «Ficha de la mascota» (/mascotas): se busca al tutor (por nombre, apellido o documento) y
// se ven sus mascotas con número de historia, edad, peso y alertas. Recepción, veterinario y
// administración registran y editan; solo recepción y administración cambian la mascota de tutor.
// Una mascota fallecida se ve (con la fecha y la causa) pero no se edita ni se transfiere. No hay
// borrado. Recepción y veterinaria registran el fallecimiento de una mascota activa (M1-005).
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  mascotasDeTutor,
  especiesParaMascotas,
  type MascotaApi,
  type MascotaConHistorialApi,
} from '../../api/mascotas';
import type { EspecieApi } from '../../api/catalogos';
import { buscarTutores, type TutorApi } from '../../api/tutores';
import { ErrorApi, mensajeDe } from '../../api/http';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Card } from '../../components/ui/Card';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Notice } from '../../components/ui/Notice';
import pantalla from '../../components/ui/Pantalla.module.css';
import { Pill } from '../../components/ui/Pill';
import tabla from '../../components/ui/Tabla.module.css';
import { formatearFechaHora } from '../../lib/fechas';
import { CambiarTutorDeMascota } from './CambiarTutorDeMascota';
import {
  ETIQUETA_ALERTA,
  ETIQUETA_SEXO,
  ETIQUETA_TAMANO,
  formatearEdad,
  formatearFechaDeCalendario,
  formatearPeso,
  hoyEnLaClinica,
} from './etiquetasDeMascotas';
import { FormularioDeMascota } from './FormularioDeMascota';
import styles from './GestionarMascotas.module.css';
import { RegistrarFallecimiento } from './RegistrarFallecimiento';

const MINIMO_BUSQUEDA = 2;

type Ventana =
  | { tipo: 'formulario'; mascota: MascotaApi | null }
  | { tipo: 'tutor'; mascota: MascotaApi }
  | { tipo: 'fallecimiento'; mascota: MascotaApi };

export function GestionarMascotasPage() {
  const { sesion } = useAuth();
  const roles = sesion?.roles ?? [];
  const puedeCambiarTutor = roles.some((r) => r === 'RECEPCIONISTA' || r === 'ADMIN_CLINICA');
  const esAdmin = roles.includes('ADMIN_CLINICA');
  // M1-005: la administración no registra fallecimientos (lo hacen recepción y veterinaria).
  const puedeRegistrarFallecimiento = roles.some(
    (r) => r === 'RECEPCIONISTA' || r === 'VETERINARIO',
  );
  const zona = sesion?.zonaHoraria;
  const [parametros] = useSearchParams();

  const [escrito, setEscrito] = useState(parametros.get('q') ?? '');
  const [errorBusqueda, setErrorBusqueda] = useState<string | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [candidatos, setCandidatos] = useState<TutorApi[] | null>(null);
  const [tutor, setTutor] = useState<TutorApi | null>(null);
  const [mascotas, setMascotas] = useState<MascotaApi[] | null>(null);
  const [cargando, setCargando] = useState(false);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [especies, setEspecies] = useState<EspecieApi[]>([]);
  const [ventana, setVentana] = useState<Ventana | null>(null);
  const [aviso, setAviso] = useState<{ tipo: 'success' | 'warning'; texto: string } | null>(null);
  const secuencia = useRef(0);

  useEffect(() => {
    let vigente = true;
    especiesParaMascotas(esAdmin)
      .then((r) => vigente && setEspecies(r.items))
      .catch(() => vigente && setEspecies([]));
    return () => {
      vigente = false;
    };
  }, [esAdmin]);

  const cargarMascotas = useCallback(async (t: TutorApi) => {
    const mia = ++secuencia.current;
    setCargando(true);
    setErrorCarga(null);
    try {
      const r = await mascotasDeTutor(t.tutorId);
      if (mia === secuencia.current) setMascotas(r.items);
    } catch (causa) {
      if (mia === secuencia.current) setErrorCarga(mensajeDe(causa));
    } finally {
      if (mia === secuencia.current) setCargando(false);
    }
  }, []);

  const elegirTutor = useCallback(
    async (t: TutorApi) => {
      setTutor(t);
      setMascotas(null);
      await cargarMascotas(t);
    },
    [cargarMascotas],
  );

  const buscar = useCallback(
    async (texto: string) => {
      setBuscando(true);
      setAviso(null);
      try {
        const pagina = await buscarTutores(texto, 1, 10);
        setCandidatos(pagina.items);
        setTutor(null);
        setMascotas(null);
        // Un solo resultado (por ejemplo, por documento): se abre directamente.
        if (pagina.items.length === 1) await elegirTutor(pagina.items[0]);
      } catch (causa) {
        if (causa instanceof ErrorApi && causa.codigoError === 'BUSQUEDA_MUY_CORTA') {
          setErrorBusqueda(causa.message);
        } else {
          setErrorBusqueda(mensajeDe(causa));
        }
        setCandidatos(null);
      } finally {
        setBuscando(false);
      }
    },
    [elegirTutor],
  );

  // Llegar desde «Tutores» con `?q=` busca de una vez.
  const inicial = useRef(parametros.get('q'));
  useEffect(() => {
    const q = inicial.current?.trim();
    if (q && q.length >= MINIMO_BUSQUEDA) void buscar(q);
  }, [buscar]);

  function enviarBusqueda(evento: FormEvent) {
    evento.preventDefault();
    const texto = escrito.trim();
    if (texto.length < MINIMO_BUSQUEDA) {
      setErrorBusqueda('La búsqueda necesita al menos 2 caracteres.');
      return;
    }
    setErrorBusqueda(null);
    void buscar(texto);
  }

  async function guardado(texto: string) {
    setVentana(null);
    setAviso({ tipo: 'success', texto });
    if (tutor) await cargarMascotas(tutor);
  }

  async function conflicto(texto: string) {
    setVentana(null);
    setAviso({ tipo: 'warning', texto });
    if (tutor) await cargarMascotas(tutor);
  }

  async function tutorCambiado(resultado: MascotaConHistorialApi, nuevo: TutorApi) {
    setVentana(null);
    setAviso({
      tipo: 'success',
      texto: `${resultado.nombre} (${resultado.numeroHistoria}) ahora es de ${nuevo.nombre}. El cambio quedó en el historial (${resultado.historialDeTutor.length} ${
        resultado.historialDeTutor.length === 1 ? 'cambio' : 'cambios'
      }).`,
    });
    // La mascota ya no es de este tutor: sale de la lista.
    if (tutor) await cargarMascotas(tutor);
  }

  const hoy = hoyEnLaClinica(zona);

  return (
    <div className={pantalla.pagina}>
      <div className={pantalla.cabecera}>
        <div>
          <h1 className={pantalla.titulo}>Ficha de la mascota</h1>
          <p className={tabla.secundario}>
            Las mascotas de cada tutor, con su número de historia, edad, peso y alertas.
          </p>
        </div>
        {tutor && (
          <Button onClick={() => setVentana({ tipo: 'formulario', mascota: null })}>
            Nueva mascota
          </Button>
        )}
      </div>

      {aviso && <Notice variant={aviso.tipo} title={aviso.texto} />}

      <form
        className={pantalla.filtros}
        onSubmit={enviarBusqueda}
        role="search"
        aria-label="Buscar al tutor"
      >
        <div className={styles.buscador}>
          <Campo
            etiqueta="Buscar al tutor por nombre, apellido o documento"
            error={errorBusqueda ?? undefined}
            ayuda="Al menos 2 caracteres."
          >
            {(props) => (
              <input
                {...props}
                className="control"
                value={escrito}
                onChange={(e) => setEscrito(e.target.value)}
              />
            )}
          </Campo>
        </div>
        <Button type="submit" variant="secondary" disabled={buscando}>
          {buscando ? 'Buscando…' : 'Buscar tutor'}
        </Button>
      </form>

      {candidatos !== null && candidatos.length === 0 && (
        <Vacio
          titulo="Ningún tutor coincide"
          descripcion="Revise el texto o registre al tutor en la pantalla «Tutores»."
        />
      )}

      {candidatos !== null && candidatos.length > 1 && !tutor && (
        <ul className={styles.resultados} aria-label="Tutores encontrados">
          {candidatos.map((t) => (
            <li key={t.tutorId} className={styles.resultado}>
              <span>
                {t.nombre} · {t.tipoDocumento} {t.numeroDocumento}
              </span>
              <Button
                variant="secondary"
                aria-label={`Ver mascotas de ${t.nombre}`}
                onClick={() => void elegirTutor(t)}
              >
                Ver mascotas
              </Button>
            </li>
          ))}
        </ul>
      )}

      {tutor && (
        <Card>
          <div className={styles.tutor}>
            <div className={styles.tutorDatos}>
              <strong>{tutor.nombre}</strong>
              <span className={tabla.secundario}>
                {tutor.tipoDocumento} {tutor.numeroDocumento}
                {tutor.telefono ? ` · ${tutor.telefono}` : ''}
              </span>
            </div>
            {candidatos && candidatos.length > 1 && (
              <Button variant="secondary" onClick={() => setTutor(null)}>
                Elegir otro tutor
              </Button>
            )}
          </div>
        </Card>
      )}

      {tutor &&
        (errorCarga ? (
          <ErrorDeCarga mensaje={errorCarga} onReintentar={() => void cargarMascotas(tutor)} />
        ) : !mascotas || cargando ? (
          <Cargando texto="Cargando mascotas…" />
        ) : mascotas.length === 0 ? (
          <Vacio
            titulo="Este tutor no tiene mascotas"
            descripcion="Regístrela con «Nueva mascota»."
          />
        ) : (
          <Card>
            <div className={tabla.envoltura}>
              <table className={tabla.tabla} aria-label="Mascotas">
                <thead>
                  <tr>
                    <th scope="col">Historia</th>
                    <th scope="col">Mascota</th>
                    <th scope="col">Sexo</th>
                    <th scope="col">Edad</th>
                    <th scope="col">Tamaño</th>
                    <th scope="col">Peso</th>
                    <th scope="col">Alertas</th>
                    <th scope="col">Estado</th>
                    <th scope="col">Actualizado</th>
                    <th scope="col">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {mascotas.map((m) => {
                    const especie = especies.find((e) => e.especieId === m.especieId);
                    const raza = especie?.razas.find((r) => r.razaId === m.razaId);
                    return (
                      <tr key={m.mascotaId}>
                        <td className={styles.historia}>{m.numeroHistoria}</td>
                        <td>
                          {m.nombre}
                          <div className={tabla.secundario}>
                            {[especie?.nombre, raza?.nombre].filter(Boolean).join(' · ') || '—'}
                          </div>
                        </td>
                        <td>{ETIQUETA_SEXO[m.sexo]}</td>
                        <td>{formatearEdad(m.edad)}</td>
                        <td>{ETIQUETA_TAMANO[m.tamano]}</td>
                        <td>{formatearPeso(m.pesoKg)}</td>
                        <td>
                          {m.alertas.length === 0 ? (
                            <span className={tabla.secundario}>Sin alertas</span>
                          ) : (
                            <div className={styles.alertas}>
                              {m.alertas.map((a) => (
                                <span key={a.tipo} title={a.descripcion}>
                                  <Pill
                                    label={`${ETIQUETA_ALERTA[a.tipo]}: ${a.descripcion}`}
                                    variant="warning"
                                  />
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td>
                          <Pill
                            label={m.estado === 'ACTIVA' ? 'Activa' : 'Fallecida'}
                            variant={m.estado === 'ACTIVA' ? 'success' : 'neutral'}
                          />
                          {m.estado === 'FALLECIDA' && m.fallecimiento && (
                            <div className={tabla.secundario}>
                              {`Falleció el ${formatearFechaDeCalendario(m.fallecimiento.fecha)}`}
                              {m.fallecimiento.causa ? ` · ${m.fallecimiento.causa}` : ''}
                              {m.fallecimiento.registradaEn
                                ? ` · registrado ${formatearFechaHora(m.fallecimiento.registradaEn, zona)}`
                                : ''}
                            </div>
                          )}
                        </td>
                        <td>{m.actualizadoEn ? formatearFechaHora(m.actualizadoEn, zona) : '—'}</td>
                        <td>
                          {m.estado === 'ACTIVA' ? (
                            <div className={styles.acciones}>
                              {/* M1-015: abre el carnet de vacunación. */}
                              <Link
                                to={`/mascotas/${m.mascotaId}/carnet`}
                                aria-label={`Ver el carnet de vacunación de ${m.nombre}`}
                              >
                                Carnet
                              </Link>
                              <Button
                                variant="secondary"
                                aria-label={`Editar a ${m.nombre}`}
                                onClick={() => setVentana({ tipo: 'formulario', mascota: m })}
                              >
                                Editar
                              </Button>
                              {puedeCambiarTutor && (
                                <Button
                                  variant="secondary"
                                  aria-label={`Cambiar el tutor de ${m.nombre}`}
                                  onClick={() => setVentana({ tipo: 'tutor', mascota: m })}
                                >
                                  Cambiar tutor
                                </Button>
                              )}
                              {puedeRegistrarFallecimiento && (
                                <Button
                                  variant="secondary"
                                  aria-label={`Registrar el fallecimiento de ${m.nombre}`}
                                  onClick={() => setVentana({ tipo: 'fallecimiento', mascota: m })}
                                >
                                  Registrar fallecimiento
                                </Button>
                              )}
                            </div>
                          ) : (
                            <div className={styles.acciones}>
                              <Link
                                to={`/mascotas/${m.mascotaId}/carnet`}
                                aria-label={`Ver el carnet de vacunación de ${m.nombre}`}
                              >
                                Carnet
                              </Link>
                              <span className={tabla.secundario}>Solo consulta</span>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        ))}

      {tutor && ventana?.tipo === 'formulario' && (
        <FormularioDeMascota
          key={ventana.mascota?.mascotaId ?? 'nueva'}
          tutorId={tutor.tutorId}
          mascota={ventana.mascota}
          especies={especies}
          hoy={hoy}
          onCerrar={() => setVentana(null)}
          onGuardado={guardado}
          onConflicto={conflicto}
        />
      )}
      {tutor && puedeCambiarTutor && ventana?.tipo === 'tutor' && (
        <CambiarTutorDeMascota
          key={ventana.mascota.mascotaId}
          mascota={ventana.mascota}
          tutorActualId={tutor.tutorId}
          onCerrar={() => setVentana(null)}
          onCambiado={tutorCambiado}
          onConflicto={conflicto}
        />
      )}
      {tutor && puedeRegistrarFallecimiento && ventana?.tipo === 'fallecimiento' && (
        <RegistrarFallecimiento
          key={ventana.mascota.mascotaId}
          mascota={ventana.mascota}
          hoy={hoy}
          onCerrar={() => setVentana(null)}
          onRegistrado={guardado}
          onConflicto={conflicto}
        />
      )}
    </div>
  );
}
