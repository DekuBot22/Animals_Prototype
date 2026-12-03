// Feature M1-009
// Feature M1-011
// Adaptador NEUTRO de los puntos de extensión de la finalización (regla 9 del plan de plataforma):
// un registro en memoria que arranca VACÍO. M1-009 no sabe qué reglas o efectos le agregarán M1-010,
// M1-011 y M1-012: cada una, desde su propio módulo, inyecta `EXTENSIONES_FINALIZACION_ATENCION_PORT`
// y llama `registrarRegla` o `registrarEfecto` al arrancar (`onModuleInit`), sin editar el código de
// esta feature. Las reglas y los efectos se ejecutan en el orden en que se registraron.
import type {
  ComplementoDeDetalleDeAtencion,
  EfectoFinalizacionAtencion,
  ReglaFinalizacionAtencion,
  RegistroDeExtensionesDeFinalizacion,
} from '../../../../domain/ports/out/clinica/extensiones-finalizacion-atencion.port';

export class ExtensionesFinalizacionAtencionRegistro
  implements RegistroDeExtensionesDeFinalizacion
{
  private readonly _reglas: ReglaFinalizacionAtencion[] = [];
  private readonly _efectos: EfectoFinalizacionAtencion[] = [];
  private readonly _complementos: ComplementoDeDetalleDeAtencion[] = [];

  reglas(): readonly ReglaFinalizacionAtencion[] {
    return this._reglas;
  }

  efectos(): readonly EfectoFinalizacionAtencion[] {
    return this._efectos;
  }

  complementosDeDetalle(): readonly ComplementoDeDetalleDeAtencion[] {
    return this._complementos;
  }

  registrarRegla(regla: ReglaFinalizacionAtencion): void {
    this._reglas.push(regla);
  }

  registrarEfecto(efecto: EfectoFinalizacionAtencion): void {
    this._efectos.push(efecto);
  }

  registrarComplementoDeDetalle(complemento: ComplementoDeDetalleDeAtencion): void {
    this._complementos.push(complemento);
  }
}
