// Feature BASE
// ExceptionFilter global: traduce todo a `ErrorApi`. Ningún endpoint responde 5xx.
//   ErrorDominio ............ su propio HTTP (400/403/404/409/424...; un HTTP >= 500 pasa a 422)
//   validación (pipe) ....... 400 DATOS_INVALIDOS con `detalles`
//   sin token / sin permiso . 401 NO_AUTENTICADO / 403 PROHIBIDO
//   ruta inexistente ........ 404 RUTA_NO_ENCONTRADA
//   cuerpo JSON ilegible .... 400 DATOS_INVALIDOS
//   cualquier otra cosa ..... 422 ERROR_INESPERADO (con la correlación en el log y en el mensaje)
import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ErrorDominio, type DetalleError } from '../../../../../domain/errors/error-dominio';
import {
  ERRORES_GLOBALES,
  RUTA_NO_ENCONTRADA,
} from '../../../../../domain/errors/errores-globales';
import {
  fechaConOffset,
  esZonaHorariaValida,
  ZONA_HORARIA_POR_DEFECTO,
} from '../../../../../domain/model/shared/fechas';
import { ContextoPeticionService } from '../contexto/contexto-peticion.service';
import {
  correlacionDeCabecera,
  CABECERA_CORRELACION,
} from '../contexto/contexto-peticion.middleware';
import type { ErrorApi } from './error-api';

interface Traduccion {
  http: number;
  codigoError: string;
  mensaje: string;
  detalles?: DetalleError[];
  extras?: Record<string, unknown>;
}

@Catch()
export class FiltroExcepciones implements ExceptionFilter {
  private readonly logger = new Logger('Errores');

  constructor(private readonly contexto: ContextoPeticionService) {}

  catch(excepcion: unknown, host: ArgumentsHost): void {
    if (host.getType() !== 'http') return;
    const http = host.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();

    const datos = this.contexto.obtenerOpcional();
    const correlacionId =
      datos?.correlacionId ?? correlacionDeCabecera(req.headers?.[CABECERA_CORRELACION]);
    const zona = esZonaHorariaValida(datos?.zonaHoraria)
      ? datos.zonaHoraria
      : ZONA_HORARIA_POR_DEFECTO;

    const t = this.traducir(excepcion, correlacionId);
    const { detalles: _detalles, ...extras } = t.extras ?? {};
    const cuerpo: ErrorApi = {
      ...extras,
      codigoError: t.codigoError,
      mensaje: t.mensaje,
      fecha: fechaConOffset(new Date(), zona),
      ruta: (req.originalUrl ?? req.url ?? '').split('?')[0],
      correlacionId,
      ...(t.detalles && t.detalles.length > 0 ? { detalles: t.detalles } : {}),
    };

    if (res.headersSent) return;
    res.setHeader('X-Correlacion-Id', correlacionId);
    res.status(t.http).json(cuerpo);
  }

  private traducir(excepcion: unknown, correlacionId: string): Traduccion {
    if (excepcion instanceof ErrorDominio) {
      if (excepcion.http >= 500) return this.inesperado(excepcion, correlacionId);
      return {
        http: excepcion.http,
        codigoError: excepcion.codigo,
        mensaje: excepcion.message,
        detalles: excepcion.detalles,
        extras: excepcion.extras,
      };
    }

    if (excepcion instanceof HttpException) {
      const estado = excepcion.getStatus();
      if (estado === 400) return this.global('DATOS_INVALIDOS', mensajeHttp(excepcion));
      if (estado === 401) return this.global('NO_AUTENTICADO');
      if (estado === 403) return this.global('PROHIBIDO');
      if (estado === 404) {
        return {
          http: 404,
          codigoError: RUTA_NO_ENCONTRADA.codigo,
          mensaje: RUTA_NO_ENCONTRADA.mensaje,
        };
      }
      if (estado === 413 || estado === 415) {
        return this.global('DATOS_INVALIDOS', 'El cuerpo de la petición no se puede aceptar.');
      }
      return this.inesperado(excepcion, correlacionId);
    }

    // Errores de body-parser (JSON ilegible, cuerpo demasiado grande): llevan `status` y `type`.
    if (esErrorDeCuerpo(excepcion)) {
      return this.global('DATOS_INVALIDOS', 'El cuerpo de la petición no es un JSON válido.');
    }

    return this.inesperado(excepcion, correlacionId);
  }

  private global(codigo: keyof typeof ERRORES_GLOBALES, mensaje?: string): Traduccion {
    return {
      http: ERRORES_GLOBALES[codigo].http,
      codigoError: codigo,
      mensaje: mensaje ?? ERRORES_GLOBALES[codigo].mensaje,
    };
  }

  private inesperado(excepcion: unknown, correlacionId: string): Traduccion {
    const detalle =
      excepcion instanceof Error ? (excepcion.stack ?? excepcion.message) : String(excepcion);
    this.logger.error(`[${correlacionId}] Error inesperado: ${detalle}`);
    return {
      http: ERRORES_GLOBALES.ERROR_INESPERADO.http,
      codigoError: 'ERROR_INESPERADO',
      mensaje: `Ocurrió un error inesperado. Identificador de correlación: ${correlacionId}`,
    };
  }
}

function mensajeHttp(excepcion: HttpException): string {
  const respuesta = excepcion.getResponse();
  if (typeof respuesta === 'string') return respuesta;
  const mensaje = (respuesta as { message?: unknown }).message;
  if (typeof mensaje === 'string') return mensaje;
  return ERRORES_GLOBALES.DATOS_INVALIDOS.mensaje;
}

function esErrorDeCuerpo(excepcion: unknown): boolean {
  if (typeof excepcion !== 'object' || excepcion === null) return false;
  const e = excepcion as { status?: unknown; type?: unknown };
  return typeof e.type === 'string' && e.type.startsWith('entity.') && typeof e.status === 'number';
}
