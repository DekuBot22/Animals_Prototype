// Feature M1-013
// Feature M1-014
// Pantalla «Historia clínica» (/mascotas/:mascotaId/historia): la línea de tiempo clínica de una
// mascota, de solo lectura, para el veterinario y el administrador de la clínica. Atenciones
// finalizadas, vacunas, recetas y consentimientos de más reciente a más antigua, filtrables por tipo y
// rango de fechas, paginados, y la curva de peso. No hay nada que editar: ni borradores ni formularios
// de escritura. Un error de carga (incluido un conflicto) se resuelve con «Reintentar», que vuelve a
// leer. Las fechas se muestran en la zona horaria de la clínica de la sesión. M1-014: cada atención
// muestra sus adendas debajo (autor y hora) y, para el veterinario, el botón «Agregar adenda».
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  fichaResumida,
  historiaClinica,
  TIPOS_DE_REGISTRO,
  type FichaResumidaApi,
  type HistoriaClinicaApi,
  type PuntoDePesoApi,
  type RegistroDeHistoriaApi,
  type TipoDeRegistro,
} from '../../api/historia';
import { mensajeDe } from '../../api/http';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Card } from '../../components/ui/Card';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Paginacion } from '../../components/ui/Paginacion';
import { Pill, type PillVariant } from '../../components/ui/Pill';
import pantalla from '../../components/ui/Pantalla.module.css';
import { formatearFecha, formatearFechaHora } from '../../lib/fechas';
import { AgregarAdenda } from './AgregarAdenda';
import styles from './ConsultarHistoriaClinicaPage.module.css';

const TAMANO_DE_PAGINA = 20;

const ETIQUETA_DE_TIPO: Record<TipoDeRegistro, string> = {
  ATENCION: 'Atención',
  VACUNA: 'Vacuna',
  RECETA: 'Receta',
  CONSENTIMIENTO: 'Consentimiento',
};
const VARIANTE_DE_TIPO: Record<TipoDeRegistro, PillVariant> = {
  ATENCION: 'info',
  VACUNA: 'success',
  RECETA: 'neutral',
  CONSENTIMIENTO: 'warning',
};

const ETIQUETA_DE_DETALLE: Record<string, string> = {
  tipoDeAtencion: 'Tipo',
  motivo: 'Motivo',
  anamnesis: 'Anamnesis',
  diagnosticoPresuntivo: 'Diagnóstico presuntivo',
  diagnosticoDefinitivo: 'Diagnóstico definitivo',
  planTratamiento: 'Plan de tratamiento',
  observaciones: 'Observaciones',
  pesoKg: 'Peso (kg)',
  nombreVacuna: 'Vacuna',
  dosis: 'Dosis',
  codigoLote: 'Lote',
  proximaDosisFecha: 'Próxima dosis',
  codigo: 'Código',
  cantidadDeMedicamentos: 'Medicamentos',
  venceEn: 'Vence',
  tipoDeConsentimiento: 'Procedimiento',
  firmante: 'Firmante',
  tipoDeFirmante: 'Firmó como',
};

/** Un día `AAAA-MM-DD` es de calendario: se muestra tal cual, sin zona horaria. */
function diaDeCalendario(valor: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : valor;
}
const ES_DIA = new Set(['proximaDosisFecha', 'venceEn']);

function detalleVisible(registro: RegistroDeHistoriaApi): Array<[string, string]> {
  return Object.entries(registro.detalle)
    .filter(([, valor]) => valor !== null && valor !== '')
    .map(([campo, valor]) => [
      ETIQUETA_DE_DETALLE[campo] ?? campo,
      ES_DIA.has(campo) ? diaDeCalendario(String(valor)) : String(valor),
    ]);
}

function CurvaDePeso({ puntos, zona }: { puntos: PuntoDePesoApi[]; zona?: string }) {
  if (puntos.length === 0) {
    return (
      <Vacio
        titulo="Sin pesos registrados"
        descripcion="Ninguna atención finalizada tomó el peso."
      />
    );
  }
  const pesos = puntos.map((p) => Number(p.pesoKg));
  const min = Math.min(...pesos);
  const max = Math.max(...pesos);
  const rango = max - min || 1;
  const x = (i: number) => (puntos.length === 1 ? 150 : 20 + (i * 260) / (puntos.length - 1));
  const y = (peso: number) => 100 - ((peso - min) / rango) * 80;
  return (
    <>
      <svg
        className={styles.curva}
        viewBox="0 0 300 120"
        role="img"
        aria-label={`Curva de peso: de ${puntos[0].pesoKg} kg a ${puntos[puntos.length - 1].pesoKg} kg`}
      >
        <polyline
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          points={pesos.map((p, i) => `${x(i)},${y(p)}`).join(' ')}
        />
        {pesos.map((p, i) => (
          <circle key={puntos[i].atencionId} cx={x(i)} cy={y(p)} r="3" fill="currentColor" />
        ))}
      </svg>
      <ul className={styles.puntos} aria-label="Pesos registrados">
        {puntos.map((p) => (
          <li key={p.atencionId}>
            {formatearFecha(p.fecha, zona)}: {p.pesoKg} kg
          </li>
        ))}
      </ul>
    </>
  );
}

function Registro({
  registro,
  zona,
  puedeAbrirHojas,
  alAgregarAdenda,
}: {
  registro: RegistroDeHistoriaApi;
  zona?: string;
  puedeAbrirHojas: boolean;
  /** Solo el veterinario puede agregar adendas; sin esto no se ofrece el botón. */
  alAgregarAdenda?: () => Promise<void>;
}) {
  const detalle = detalleVisible(registro);
  return (
    <li>
      <Card className={styles.registro}>
        <div className={styles.encabezadoRegistro}>
          <Pill label={ETIQUETA_DE_TIPO[registro.tipo]} variant={VARIANTE_DE_TIPO[registro.tipo]} />
          <span className={styles.fecha}>{formatearFechaHora(registro.fecha, zona)}</span>
          {registro.veterinarioNombre && (
            <span className={styles.fecha}>· {registro.veterinarioNombre}</span>
          )}
        </div>
        <p>{registro.resumen}</p>
        {detalle.length > 0 && (
          <details>
            <summary>Ver detalle</summary>
            <dl className={styles.detalle}>
              {detalle.map(([etiqueta, valor]) => (
                <div key={etiqueta} style={{ display: 'contents' }}>
                  <dt>{etiqueta}</dt>
                  <dd>{valor}</dd>
                </div>
              ))}
            </dl>
          </details>
        )}
        {registro.tipo === 'ATENCION' && registro.adendas && registro.adendas.length > 0 && (
          <ul className={styles.adendas} aria-label="Adendas">
            {registro.adendas.map((a) => (
              <li key={a.adendaId} className={styles.adenda}>
                <span className={styles.fecha}>
                  Adenda · {a.autorNombre} · {formatearFechaHora(a.creadaEn, zona)}
                </span>
                <p>{a.texto}</p>
              </li>
            ))}
          </ul>
        )}
        {registro.tipo === 'ATENCION' && alAgregarAdenda && (
          <AgregarAdenda atencionId={registro.referenciaId} alAgregar={alAgregarAdenda} />
        )}
        {puedeAbrirHojas && registro.tipo === 'RECETA' && (
          <Link to={`/recetas/${registro.referenciaId}/imprimir`}>Ver receta</Link>
        )}
        {puedeAbrirHojas && registro.tipo === 'CONSENTIMIENTO' && (
          <Link to={`/consentimientos/${registro.referenciaId}/imprimir`}>Ver consentimiento</Link>
        )}
      </Card>
    </li>
  );
}

export function ConsultarHistoriaClinicaPage() {
  const { mascotaId = '' } = useParams();
  const { sesion } = useAuth();
  const zona = sesion?.zonaHoraria;
  // Las hojas de receta y consentimiento son del veterinario (su ruta se limita a «Atención clínica»).
  const puedeAbrirHojas = sesion?.roles.includes('VETERINARIO') ?? false;
  // M1-014: agregar una adenda también es solo del veterinario (el administrador solo lee).
  const puedeAgregarAdenda = puedeAbrirHojas;

  const [ficha, setFicha] = useState<FichaResumidaApi | null>(null);
  const [historia, setHistoria] = useState<HistoriaClinicaApi | null>(null);
  const [errorDeCarga, setErrorDeCarga] = useState<string | null>(null);
  const [tipo, setTipo] = useState<TipoDeRegistro | ''>('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [pagina, setPagina] = useState(1);

  const cargar = useCallback(async () => {
    setErrorDeCarga(null);
    try {
      setHistoria(
        await historiaClinica(mascotaId, {
          tipo,
          desde,
          hasta,
          pagina,
          tamanoPagina: TAMANO_DE_PAGINA,
        }),
      );
    } catch (causa) {
      setHistoria(null);
      setErrorDeCarga(mensajeDe(causa));
    }
  }, [mascotaId, tipo, desde, hasta, pagina]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  // El encabezado es un adorno: si la ficha no carga, la historia se muestra igual.
  useEffect(() => {
    let vigente = true;
    fichaResumida(mascotaId)
      .then((f) => vigente && setFicha(f))
      .catch(() => vigente && setFicha(null));
    return () => {
      vigente = false;
    };
  }, [mascotaId]);

  const filtrar = (cambio: () => void) => {
    cambio();
    setPagina(1);
  };
  const hayFiltro = tipo !== '' || desde !== '' || hasta !== '';
  const rangoInvertido = desde !== '' && hasta !== '' && desde > hasta;

  return (
    <div className={pantalla.pagina}>
      <div className={pantalla.cabecera}>
        <h1 className={pantalla.titulo}>
          Historia clínica{ficha ? ` de ${ficha.mascota.nombre}` : ''}
        </h1>
        {ficha && (
          <>
            <Pill label={`Historia ${ficha.mascota.numeroHistoria}`} variant="neutral" />
            {ficha.mascota.estado === 'FALLECIDA' && <Pill label="Fallecida" variant="warning" />}
          </>
        )}
      </div>

      <form
        className={pantalla.filtros}
        aria-label="Filtros de la historia"
        onSubmit={(e) => e.preventDefault()}
      >
        <Campo etiqueta="Tipo de registro">
          {(p) => (
            <select
              {...p}
              value={tipo}
              onChange={(e) => filtrar(() => setTipo(e.target.value as TipoDeRegistro | ''))}
            >
              <option value="">Todos</option>
              {TIPOS_DE_REGISTRO.map((t) => (
                <option key={t} value={t}>
                  {ETIQUETA_DE_TIPO[t]}
                </option>
              ))}
            </select>
          )}
        </Campo>
        <Campo etiqueta="Desde">
          {(p) => (
            <input
              {...p}
              type="date"
              value={desde}
              onChange={(e) => filtrar(() => setDesde(e.target.value))}
            />
          )}
        </Campo>
        <Campo
          etiqueta="Hasta"
          error={
            rangoInvertido ? 'La fecha hasta no puede ser anterior a la fecha desde.' : undefined
          }
        >
          {(p) => (
            <input
              {...p}
              type="date"
              value={hasta}
              onChange={(e) => filtrar(() => setHasta(e.target.value))}
            />
          )}
        </Campo>
        {hayFiltro && (
          <Button
            variant="secondary"
            onClick={() =>
              filtrar(() => {
                setTipo('');
                setDesde('');
                setHasta('');
              })
            }
          >
            Quitar filtros
          </Button>
        )}
      </form>

      {errorDeCarga ? (
        <ErrorDeCarga
          titulo="No se pudo cargar la historia"
          mensaje={errorDeCarga}
          onReintentar={cargar}
        />
      ) : !historia ? (
        <Cargando />
      ) : (
        <>
          <section aria-labelledby="titulo-linea">
            <h2 id="titulo-linea" className={pantalla.subtitulo}>
              Línea de tiempo
            </h2>
            {historia.items.length === 0 ? (
              <Vacio
                titulo={
                  hayFiltro ? 'Ningún registro coincide con los filtros' : 'Sin registros clínicos'
                }
                descripcion={
                  hayFiltro
                    ? 'Quite los filtros o cambie el rango de fechas.'
                    : 'La mascota todavía no tiene atenciones finalizadas.'
                }
              />
            ) : (
              <ol className={styles.linea}>
                {historia.items.map((r) => (
                  <Registro
                    key={`${r.tipo}-${r.referenciaId}`}
                    registro={r}
                    zona={zona}
                    puedeAbrirHojas={puedeAbrirHojas}
                    alAgregarAdenda={puedeAgregarAdenda ? cargar : undefined}
                  />
                ))}
              </ol>
            )}
            <Paginacion
              pagina={historia.pagina}
              tamanoPagina={historia.tamanoPagina}
              total={historia.total}
              onCambiar={setPagina}
            />
          </section>
          <section aria-labelledby="titulo-curva">
            <h2 id="titulo-curva" className={pantalla.subtitulo}>
              Curva de peso
            </h2>
            <CurvaDePeso puntos={historia.curvaPeso} zona={zona} />
          </section>
        </>
      )}
    </div>
  );
}
