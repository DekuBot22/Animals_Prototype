// Feature BASE
// Feature M2-001
// Cliente HTTP único de la app. Agrega la sesión (Authorization), X-Correlacion-Id y, si se
// pide, X-Sede-Id; lee el formato ErrorApi del backend (plan de plataforma) y conserva su
// `mensaje` tal cual para mostrarlo al usuario. Habla con el backend de M2 (mismo origen, proxy
// de Vite) y, con `baseUrl`, con el de M0 (sesión, sedes y clínica).

const API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL ?? '';

/** Backend de M0 (inicio de sesión único, barra de sede y clínica). */
export const PLATAFORMA_URL: string =
  import.meta.env.VITE_PLATAFORMA_URL ?? 'http://localhost:3000';

export const SIN_CONEXION = 'SIN_CONEXION';
export const RESPUESTA_INESPERADA = 'RESPUESTA_INESPERADA';
export const NO_AUTENTICADO = 'NO_AUTENTICADO';
export const VERSION_EN_CONFLICTO = 'VERSION_EN_CONFLICTO';

export interface DetalleError {
  campo: string;
  problema: string;
}

export interface CitaEnErrorApi {
  citaId: string;
  inicio: string;
  mascotaNombre: string;
}

export class ErrorApi extends Error {
  constructor(
    // 0 si no hubo respuesta (backend apagado o sin red).
    readonly status: number,
    readonly codigoError: string,
    mensaje: string,
    readonly detalles: DetalleError[] = [],
    readonly correlacionId?: string,
    readonly fecha?: string,
    readonly citas: CitaEnErrorApi[] = [],
  ) {
    super(mensaje);
    this.name = 'ErrorApi';
  }

  get esConflictoDeVersion(): boolean {
    return this.codigoError === VERSION_EN_CONFLICTO;
  }
}

export interface ConfiguracionHttp {
  // Devuelve el token de la sesión actual, si hay.
  obtenerToken(): string | null;
  // Se invoca cuando el backend responde NO_AUTENTICADO a una petición que llevaba token.
  alNoAutenticado(error: ErrorApi): void;
}

let configuracion: ConfiguracionHttp = {
  obtenerToken: () => null,
  alNoAutenticado: () => undefined,
};

export function configurarHttp(nueva: ConfiguracionHttp): void {
  configuracion = nueva;
}

export type Consulta = Record<string, string | number | boolean | null | undefined>;

export interface OpcionesPeticion {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  consulta?: Consulta;
  // Sede activa; solo las operaciones de una sede la usan.
  sedeId?: string;
  // Para pasar un token propio (por ejemplo, el recién canjeado en el inicio de sesión único) sin
  // tocar la sesión.
  token?: string;
  // Petición pública (canje de código): no agrega Authorization aunque haya sesión.
  sinSesion?: boolean;
  // Otro backend (por ejemplo `PLATAFORMA_URL`, el de M0). Por defecto, el de M2.
  baseUrl?: string;
}

export function nuevoCorrelacionId(): string {
  const cripto = globalThis.crypto;
  if (cripto && typeof cripto.randomUUID === 'function') return cripto.randomUUID();
  const parte = () =>
    Math.floor(Math.random() * 0x10000)
      .toString(16)
      .padStart(4, '0');
  return `${parte()}${parte()}-${parte()}-4${parte().slice(1)}-a${parte().slice(1)}-${parte()}${parte()}${parte()}`;
}

function construirUrl(base: string, ruta: string, consulta?: Consulta): string {
  const parametros = new URLSearchParams();
  for (const [clave, valor] of Object.entries(consulta ?? {})) {
    if (valor === undefined || valor === null || valor === '') continue;
    parametros.set(clave, String(valor));
  }
  const texto = parametros.toString();
  return `${base}${ruta}${texto ? `?${texto}` : ''}`;
}

export async function peticion<T = void>(
  ruta: string,
  opciones: OpcionesPeticion = {},
): Promise<T> {
  const token = opciones.sinSesion ? null : (opciones.token ?? configuracion.obtenerToken());
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Correlacion-Id': nuevoCorrelacionId(),
  };
  if (opciones.body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  if (opciones.sedeId) headers['X-Sede-Id'] = opciones.sedeId;

  const servicio = opciones.baseUrl === undefined ? 'agenda' : 'plataforma';
  let respuesta: Response;
  try {
    respuesta = await fetch(
      construirUrl(opciones.baseUrl ?? API_BASE_URL, ruta, opciones.consulta),
      {
        method: opciones.method ?? 'GET',
        headers,
        // Con el backend de M2 el navegador ve un solo origen; con M0 no se necesitan cookies.
        credentials: opciones.baseUrl === undefined ? 'same-origin' : 'omit',
        body: opciones.body === undefined ? undefined : JSON.stringify(opciones.body),
      },
    );
  } catch {
    throw sinConexion(servicio);
  }

  if (respuesta.status === 204) return undefined as T;

  const texto = await respuesta.text().catch(() => '');
  let contenido: unknown = null;
  if (texto) {
    try {
      contenido = JSON.parse(texto);
    } catch {
      contenido = null;
    }
  }

  if (!respuesta.ok) {
    const error = aErrorApi(respuesta.status, contenido, servicio);
    if (error.codigoError === NO_AUTENTICADO && token) configuracion.alNoAutenticado(error);
    throw error;
  }
  return contenido as T;
}

type Servicio = 'agenda' | 'plataforma';

const NOMBRE_SERVICIO: Record<Servicio, string> = {
  agenda: 'el servicio de Agenda',
  plataforma: 'la plataforma',
};

function sinConexion(servicio: Servicio): ErrorApi {
  return new ErrorApi(
    0,
    SIN_CONEXION,
    `No se pudo conectar con ${NOMBRE_SERVICIO[servicio]}. Verifique que el servicio esté encendido e intente de nuevo.`,
  );
}

function aErrorApi(status: number, contenido: unknown, servicio: Servicio): ErrorApi {
  if (typeof contenido === 'object' && contenido !== null) {
    const c = contenido as Record<string, unknown>;
    if (typeof c.codigoError === 'string') {
      const detalles = Array.isArray(c.detalles)
        ? c.detalles.filter(
            (d): d is DetalleError =>
              typeof d === 'object' &&
              d !== null &&
              typeof (d as DetalleError).campo === 'string' &&
              typeof (d as DetalleError).problema === 'string',
          )
        : [];
      return new ErrorApi(
        status,
        c.codigoError,
        typeof c.mensaje === 'string' && c.mensaje ? c.mensaje : c.codigoError,
        detalles,
        typeof c.correlacionId === 'string' ? c.correlacionId : undefined,
        typeof c.fecha === 'string' ? c.fecha : undefined,
        Array.isArray(c.citas) ? c.citas.filter(esCitaEnErrorApi) : [],
      );
    }
  }
  // Los servicios nunca responden 5xx con cuerpo propio: un 5xx sin ErrorApi viene del proxy o
  // de una puerta de enlace que no alcanzó el backend.
  if (status >= 500) return sinConexion(servicio);
  return new ErrorApi(
    status,
    RESPUESTA_INESPERADA,
    `${NOMBRE_SERVICIO[servicio][0].toUpperCase()}${NOMBRE_SERVICIO[servicio].slice(1)} respondió con un error inesperado (${status}).`,
  );
}

function esCitaEnErrorApi(valor: unknown): valor is CitaEnErrorApi {
  if (typeof valor !== 'object' || valor === null) return false;
  const cita = valor as Record<string, unknown>;
  return (
    typeof cita.citaId === 'string' &&
    typeof cita.inicio === 'string' &&
    typeof cita.mascotaNombre === 'string'
  );
}

export function mensajeDe(error: unknown, porDefecto = 'Ocurrió un error inesperado.'): string {
  return error instanceof Error && error.message ? error.message : porDefecto;
}
