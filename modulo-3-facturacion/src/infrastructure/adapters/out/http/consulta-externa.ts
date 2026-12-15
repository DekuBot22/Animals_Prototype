// Feature M3-007
import { HttpService } from '@nestjs/axios';
import axios from 'axios';
import { esFechaHoraConOffset } from '../../../../domain/model/shared/fechas';
import { PATRON_UUID } from '../../../../domain/model/shared/sobre-evento';
import type { Entorno } from '../../../config/entorno';
import type { ContextoPeticionService } from '../../in/http/contexto/contexto-peticion.service';
import { FabricaClientesHttp } from './fabrica-clientes-http';

interface ContratoConsulta {
  conSede: boolean;
  rutaDetalle: string;
  codigo404: string;
}
function esErrorEsperado(datos: string, codigo: string): boolean {
  let error: Record<string, unknown>;
  try {
    error = JSON.parse(datos);
  } catch {
    // Evita que el registro del cliente incluya fragmentos del cuerpo recibido.
    return false;
  }
  return (
    error?.codigoError === codigo &&
    typeof error.mensaje === 'string' &&
    typeof error.ruta === 'string' &&
    esFechaHoraConOffset(error.fecha) &&
    typeof error.correlacionId === 'string' &&
    PATRON_UUID.test(error.correlacionId) &&
    (error.detalles === undefined ||
      (Array.isArray(error.detalles) &&
        error.detalles.every(
          (d: Record<string, unknown>) =>
            typeof d?.campo === 'string' && typeof d?.problema === 'string',
        )))
  );
}

// Instancia aislada por destino. Se rechazan aquí los 404 ajenos al contrato para que
// la base los cuente dentro del circuito, antes de traducirlos a errores de negocio.
export function fabricaConsulta(
  contexto: ContextoPeticionService,
  entorno: Entorno,
  contrato: ContratoConsulta,
) {
  const transporte = axios.create({ maxRedirects: 0 });
  if (!contrato.conSede)
    transporte.interceptors.request.use((config) => {
      config.headers.delete('X-Sede-Id');
      return config;
    });
  transporte.interceptors.response.use((respuesta) => {
    if (respuesta.status === 200 || (respuesta.status >= 400 && respuesta.status !== 404))
      return respuesta;
    if (
      respuesta.status === 404 &&
      respuesta.config.url?.includes(contrato.rutaDetalle + '/') &&
      esErrorEsperado(respuesta.data, contrato.codigo404)
    )
      return respuesta;
    throw new Error('Respuesta HTTP ' + respuesta.status + ' fuera del contrato.');
  });
  return new FabricaClientesHttp(new HttpService(transporte), contexto, entorno);
}
