// Feature M1-003
// Pantalla «Tutores» (/tutores): buscar por nombre, apellido o documento (US1), registrar y editar
// (US1, US2). Recepcionista y administrador registran y editan; el veterinario solo busca y ve.
// No hay borrado: un tutor no se elimina.
// Feature M1-004: enlace «Mascotas» de cada fila hacia la ficha de la mascota.
import { Link } from 'react-router-dom';
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  buscarTutores,
  type PaginaDeTutores,
  type TipoDeDocumento,
  type TutorApi,
} from '../../api/tutores';
import { ErrorApi, mensajeDe } from '../../api/http';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Card } from '../../components/ui/Card';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Notice } from '../../components/ui/Notice';
import pantalla from '../../components/ui/Pantalla.module.css';
import { Paginacion } from '../../components/ui/Paginacion';
import { Pill } from '../../components/ui/Pill';
import tabla from '../../components/ui/Tabla.module.css';
import { formatearFechaHora } from '../../lib/fechas';
import { ETIQUETA_DOCUMENTO } from './etiquetasDeTutores';
import { FormularioDeTutor } from './FormularioDeTutor';
import styles from './GestionarTutores.module.css';

const TAMANO_PAGINA = 20;
const MINIMO_BUSQUEDA = 2;

type Ventana = { tipo: 'formulario'; tutor: TutorApi | null };

export function GestionarTutoresPage() {
  const { sesion } = useAuth();
  const puedeEditar =
    !!sesion && sesion.roles.some((r) => r === 'RECEPCIONISTA' || r === 'ADMIN_CLINICA');
  const zona = sesion?.zonaHoraria;

  const [datos, setDatos] = useState<PaginaDeTutores | null>(null);
  const [cargando, setCargando] = useState(false);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [errorBusqueda, setErrorBusqueda] = useState<string | null>(null);
  const [escrito, setEscrito] = useState('');
  // Texto con el que se buscó (nulo = todavía no se busca nada).
  const [q, setQ] = useState<string | null>(null);
  const [pagina, setPagina] = useState(1);
  const [ventana, setVentana] = useState<Ventana | null>(null);
  const [aviso, setAviso] = useState<{ tipo: 'success' | 'warning'; texto: string } | null>(null);
  // Las respuestas viejas no pisan a las nuevas.
  const secuencia = useRef(0);

  const cargar = useCallback(async () => {
    if (q === null) return;
    const mia = ++secuencia.current;
    setCargando(true);
    setErrorCarga(null);
    try {
      const resultado = await buscarTutores(q, pagina, TAMANO_PAGINA);
      if (mia === secuencia.current) setDatos(resultado);
    } catch (causa) {
      if (mia !== secuencia.current) return;
      if (causa instanceof ErrorApi && causa.codigoError === 'BUSQUEDA_MUY_CORTA') {
        setDatos(null);
        setErrorBusqueda(causa.message);
      } else {
        setErrorCarga(mensajeDe(causa));
      }
    } finally {
      if (mia === secuencia.current) setCargando(false);
    }
  }, [q, pagina]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  function buscar(evento: FormEvent) {
    evento.preventDefault();
    const texto = escrito.trim();
    if (texto.length < MINIMO_BUSQUEDA) {
      setErrorBusqueda('La búsqueda necesita al menos 2 caracteres.');
      return;
    }
    setErrorBusqueda(null);
    setPagina(1);
    setQ(texto);
  }

  /** Muestra al tutor por su documento (el número es único en la clínica). */
  function mostrarPorDocumento(numeroDocumento: string) {
    setEscrito(numeroDocumento);
    setErrorBusqueda(null);
    setPagina(1);
    setQ(numeroDocumento);
  }

  async function guardado(texto: string, numeroDocumento: string) {
    setVentana(null);
    setAviso({ tipo: 'success', texto });
    // Mismo texto: la búsqueda no cambia sola, se vuelve a pedir.
    if (q === numeroDocumento && pagina === 1) await cargar();
    else mostrarPorDocumento(numeroDocumento);
  }

  async function conflicto(texto: string) {
    setVentana(null);
    setAviso({ tipo: 'warning', texto });
    await cargar();
  }

  async function abrirExistente(tipo: TipoDeDocumento, numeroDocumento: string) {
    try {
      const resultado = await buscarTutores(numeroDocumento, 1, TAMANO_PAGINA);
      const existente = resultado.items.find(
        (t) => t.tipoDocumento === tipo && t.numeroDocumento === numeroDocumento.toUpperCase(),
      );
      mostrarPorDocumento(numeroDocumento);
      setAviso(null);
      setVentana(existente ? { tipo: 'formulario', tutor: existente } : null);
    } catch (causa) {
      setVentana(null);
      setErrorCarga(mensajeDe(causa));
    }
  }

  const aMostrar = datos?.items ?? [];

  return (
    <div className={pantalla.pagina}>
      <div className={pantalla.cabecera}>
        <div>
          <h1 className={pantalla.titulo}>Tutores</h1>
          <p className={tabla.secundario}>
            Responsables de las mascotas: quienes reciben la factura y los recordatorios.
          </p>
        </div>
        {puedeEditar && (
          <Button onClick={() => setVentana({ tipo: 'formulario', tutor: null })}>
            Nuevo tutor
          </Button>
        )}
      </div>

      {aviso && <Notice variant={aviso.tipo} title={aviso.texto} />}

      <form
        className={pantalla.filtros}
        onSubmit={buscar}
        role="search"
        aria-label="Buscar tutores"
      >
        <div className={styles.buscador}>
          <Campo
            etiqueta="Buscar por nombre, apellido o documento"
            error={errorBusqueda ?? undefined}
            ayuda="Al menos 2 caracteres. No importan las tildes ni las mayúsculas."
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
        <Button type="submit" variant="secondary">
          Buscar
        </Button>
      </form>

      {errorCarga ? (
        <ErrorDeCarga mensaje={errorCarga} onReintentar={() => void cargar()} />
      ) : q === null ? (
        <Vacio
          titulo="Busque un tutor"
          descripcion={
            puedeEditar
              ? 'Escriba su nombre, apellido o documento. Si no existe, regístrelo con «Nuevo tutor».'
              : 'Escriba su nombre, apellido o documento.'
          }
        />
      ) : !datos && cargando ? (
        <Cargando texto="Buscando tutores…" />
      ) : !datos ? null : datos.total === 0 ? (
        <Vacio
          titulo="Ningún tutor coincide"
          descripcion={
            puedeEditar
              ? 'Revise el texto o regístrelo con «Nuevo tutor».'
              : 'Revise el texto buscado.'
          }
        />
      ) : (
        <Card>
          <div className={tabla.envoltura}>
            <table className={tabla.tabla} aria-label="Tutores">
              <thead>
                <tr>
                  <th scope="col">Documento</th>
                  <th scope="col">Tutor</th>
                  <th scope="col">Contacto</th>
                  <th scope="col">Recordatorios</th>
                  <th scope="col">Mascotas activas</th>
                  <th scope="col">Actualizado</th>
                  {puedeEditar && <th scope="col">Acciones</th>}
                </tr>
              </thead>
              <tbody>
                {aMostrar.map((t) => (
                  <tr key={t.tutorId}>
                    <td className={styles.documento}>
                      {t.tipoDocumento} {t.numeroDocumento}
                      <div className={tabla.secundario}>{ETIQUETA_DOCUMENTO[t.tipoDocumento]}</div>
                    </td>
                    <td>
                      {t.nombre}
                      {(t.direccion || t.ciudad) && (
                        <div className={tabla.secundario}>
                          {[t.direccion, t.ciudad].filter(Boolean).join(', ')}
                        </div>
                      )}
                    </td>
                    <td>
                      {t.telefono ?? <span className={tabla.secundario}>Sin teléfono</span>}
                      <div className={tabla.secundario}>{t.email ?? 'Sin correo'}</div>
                    </td>
                    <td>
                      <Pill
                        label={t.aceptaRecordatorios ? 'Autorizados' : 'Sin autorización'}
                        variant={t.aceptaRecordatorios ? 'success' : 'neutral'}
                      />
                    </td>
                    <td>
                      {t.mascotasActivas} {/* Feature M1-004 */}
                      <Link
                        to={`/mascotas?q=${encodeURIComponent(t.numeroDocumento)}`}
                        aria-label={`Ver las mascotas de ${t.nombre}`}
                      >
                        Mascotas
                      </Link>
                    </td>
                    <td>{t.actualizadoEn ? formatearFechaHora(t.actualizadoEn, zona) : '—'}</td>
                    {puedeEditar && (
                      <td>
                        <div className={styles.acciones}>
                          <Button
                            variant="secondary"
                            aria-label={`Editar a ${t.nombre}`}
                            onClick={() => setVentana({ tipo: 'formulario', tutor: t })}
                          >
                            Editar
                          </Button>
                        </div>
                      </td>
                    )}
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
        </Card>
      )}

      {puedeEditar && ventana?.tipo === 'formulario' && (
        <FormularioDeTutor
          // Al abrir otro tutor (por «Abrir el existente») se reinicia el formulario.
          key={ventana.tutor?.tutorId ?? 'nuevo'}
          tutor={ventana.tutor}
          onCerrar={() => setVentana(null)}
          onGuardado={guardado}
          onConflicto={conflicto}
          onAbrirExistente={abrirExistente}
        />
      )}
    </div>
  );
}
