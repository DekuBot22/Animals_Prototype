// Feature BASE
// Feature M1-008
// Cliente HTTP base hacia otro módulo (`@nestjs/axios` + `opossum`). Reenvía `Authorization`,
// `X-Modulo-Cliente`, `X-Correlacion-Id` y `X-Sede-Id`, y traduce:
//   2xx con cuerpo válido ............ los datos
//   404 con ErrorApi ................. ErrorDominio con el mismo código (resultado de negocio:
//                                      NO cuenta para el circuito)
//   timeout / 5xx / red / cuerpo malformado / otro 4xx / circuito abierto
//                                      424 `<PREFIJO>_NO_DISPONIBLE` (reintentable)
// El circuito se abre tras 5 fallos seguidos y prueba de nuevo a los 30 s. Nunca se sustituye un
// dato que falta por un valor supuesto.
import { HttpService } from '@nestjs/axios';
import { Logger } from '@nestjs/common';
import CircuitBreaker from 'opossum';
import { firstValueFrom } from 'rxjs';
import type { AxiosRequestConfig, AxiosResponse } from 'axios';
import {
  DependenciaNoDisponibleError,
  ErrorDominio,
} from '../../../../domain/errors/error-dominio';
import type { CodigoNoDisponible } from '../../../../domain/errors/errores-globales';
import type { ContextoPeticionPort } from '../../../../domain/ports/out/contexto-peticion.port';

export interface OpcionesClienteHttp {
  baseUrl: string;
  timeoutMs: number;
  codigoNoDisponible: CodigoNoDisponible;
  /** Valor de `X-Modulo-Cliente` (por ejemplo `AGENDA`). */
  moduloCliente: string;
  /** Fallos seguidos que abren el circuito (por defecto 5). */
  fallosParaAbrir?: number;
  /** Espera antes de probar de nuevo con el circuito abierto (por defecto 30 000 ms). */
  esperaReintentoMs?: number;
}

export interface SolicitudHttp<T> {
  metodo?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  ruta: string;
  query?: Record<string, string | number | boolean | undefined>;
  cuerpo?: unknown;
  /** Valida y convierte el cuerpo 2xx; debe lanzar si no cumple el contrato. */
  validar?: (cuerpo: unknown) => T;
}

type Resultado<T> =
  | { tipo: 'datos'; datos: T }
  | { tipo: 'negocio'; codigo: string; mensaje: string; detalles?: ErrorDominio['detalles'] };

class FalloDeDependencia extends Error {}

export class ClienteHttpBase {
  private readonly breaker: CircuitBreaker<
    [SolicitudHttp<unknown>, Record<string, string>],
    Resultado<unknown>
  >;
  private fallosSeguidos = 0;
  private readonly registro = new Logger(ClienteHttpBase.name);
  private readonly fallosParaAbrir: number;

  constructor(
    private readonly http: Pick<HttpService, 'request'>,
    private readonly contexto: ContextoPeticionPort,
    private readonly opciones: OpcionesClienteHttp,
  ) {
    this.fallosParaAbrir = opciones.fallosParaAbrir ?? 5;
    this.breaker = new CircuitBreaker((solicitud, cabeceras) => this.enviar(solicitud, cabeceras), {
      // El timeout lo aplica axios; el del breaker es una red de seguridad un poco mayor.
      timeout: opciones.timeoutMs + 250,
      resetTimeout: opciones.esperaReintentoMs ?? 30_000,
      // La apertura la decide `registrarFallo` (5 seguidos), no un porcentaje en una ventana.
      volumeThreshold: Number.MAX_SAFE_INTEGER,
    });
    this.breaker.on('success', () => {
      this.fallosSeguidos = 0;
    });
    this.breaker.on('failure', () => {
      this.fallosSeguidos += 1;
      if (this.fallosSeguidos >= this.fallosParaAbrir && !this.breaker.opened) this.breaker.open();
    });
  }

  get circuitoAbierto(): boolean {
    return this.breaker.opened;
  }

  /** Cierra el breaker (libera temporizadores). */
  cerrar(): void {
    this.breaker.shutdown();
  }

  get<T>(ruta: string, extra: Omit<SolicitudHttp<T>, 'ruta' | 'metodo'> = {}): Promise<T> {
    return this.solicitar<T>({ ...extra, ruta, metodo: 'GET' });
  }

  post<T>(
    ruta: string,
    cuerpo: unknown,
    extra: Omit<SolicitudHttp<T>, 'ruta' | 'metodo' | 'cuerpo'> = {},
  ): Promise<T> {
    return this.solicitar<T>({ ...extra, ruta, cuerpo, metodo: 'POST' });
  }

  async solicitar<T>(solicitud: SolicitudHttp<T>): Promise<T> {
    const cabeceras = this.cabeceras();
    let resultado: Resultado<unknown>;
    try {
      resultado = await this.breaker.fire(solicitud as SolicitudHttp<unknown>, cabeceras);
    } catch (error) {
      if (error instanceof ErrorDominio) throw error;
      throw this.noDisponible(error);
    }
    if (resultado.tipo === 'negocio') {
      throw new ErrorDominio(resultado.codigo, 404, resultado.mensaje, resultado.detalles);
    }
    return resultado.datos as T;
  }

  private cabeceras(): Record<string, string> {
    const ctx = this.contexto.obtenerOpcional();
    const cabeceras: Record<string, string> = {
      'X-Modulo-Cliente': this.opciones.moduloCliente,
      Accept: 'application/json',
    };
    if (ctx?.authorization) cabeceras.Authorization = ctx.authorization;
    if (ctx?.correlacionId) cabeceras['X-Correlacion-Id'] = ctx.correlacionId;
    if (ctx?.sedeActiva) cabeceras['X-Sede-Id'] = ctx.sedeActiva;
    return cabeceras;
  }

  private async enviar(
    solicitud: SolicitudHttp<unknown>,
    cabeceras: Record<string, string>,
  ): Promise<Resultado<unknown>> {
    const configuracion: AxiosRequestConfig = {
      method: solicitud.metodo ?? 'GET',
      url: `${this.opciones.baseUrl}${solicitud.ruta.startsWith('/') ? '' : '/'}${solicitud.ruta}`,
      params: solicitud.query,
      data: solicitud.cuerpo,
      headers: cabeceras,
      timeout: this.opciones.timeoutMs,
      // Todas las respuestas llegan aquí: la clasificación es nuestra.
      validateStatus: () => true,
      // Sin transformar: el cuerpo malformado debe ser un fallo, no un string silencioso.
      responseType: 'text',
      transformResponse: [(dato: unknown) => dato],
    };

    let respuesta: AxiosResponse<unknown>;
    try {
      respuesta = await firstValueFrom(this.http.request(configuracion));
    } catch (error) {
      throw new FalloDeDependencia(
        `Sin respuesta de ${this.opciones.codigoNoDisponible}: ${String(error)}`,
      );
    }

    const cuerpo = analizarJson(respuesta.data);
    if (respuesta.status >= 200 && respuesta.status < 300) {
      if (cuerpo === ERROR_DE_FORMATO)
        throw new FalloDeDependencia('Respuesta 2xx con cuerpo malformado');
      try {
        return { tipo: 'datos', datos: solicitud.validar ? solicitud.validar(cuerpo) : cuerpo };
      } catch (error) {
        throw new FalloDeDependencia(`Respuesta 2xx que no cumple el contrato: ${String(error)}`);
      }
    }
    if (respuesta.status === 404 && esErrorApi(cuerpo)) {
      return {
        tipo: 'negocio',
        codigo: cuerpo.codigoError,
        mensaje: cuerpo.mensaje,
        detalles: cuerpo.detalles,
      };
    }
    throw new FalloDeDependencia(`Respuesta HTTP ${respuesta.status}`);
  }

  /**
   * El usuario ve el mensaje estándar del error global (sin códigos ni causas técnicas); la causa
   * queda solo en el registro del servicio, sin cabeceras ni cuerpos.
   */
  private noDisponible(error: unknown): DependenciaNoDisponibleError {
    const causa = error instanceof Error ? error.message : String(error);
    this.registro.warn(`${this.opciones.codigoNoDisponible}: ${causa}`.slice(0, 300));
    return new DependenciaNoDisponibleError(this.opciones.codigoNoDisponible);
  }
}

const ERROR_DE_FORMATO = Symbol('ERROR_DE_FORMATO');

function analizarJson(datos: unknown): unknown {
  if (typeof datos !== 'string') return datos;
  if (datos === '') return undefined;
  try {
    return JSON.parse(datos);
  } catch {
    return ERROR_DE_FORMATO;
  }
}

function esErrorApi(
  valor: unknown,
): valor is { codigoError: string; mensaje: string; detalles?: ErrorDominio['detalles'] } {
  if (typeof valor !== 'object' || valor === null) return false;
  const v = valor as Record<string, unknown>;
  return typeof v.codigoError === 'string' && v.codigoError !== '' && typeof v.mensaje === 'string';
}
