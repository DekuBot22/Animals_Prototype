// Feature M1-011
// Enchufa M1-011 a la finalización de la atención (regla 9 del plan de plataforma), como hizo M1-010:
// al arrancar el módulo (`onModuleInit`) registra en el registro neutro de M1-009, sin editar el
// código de esa feature,
//  - su regla `ReglaRecetaConAlMenosUnItem` (`registrarRegla`),
//  - su efecto `EmitirRecetaAlFinalizar` (`registrarEfecto`) y
//  - su complemento `RecetaEnDetalleDeAtencion` (`registrarComplementoDeDetalle`): el campo `receta`
//    del detalle de la atención.
// `registrar()` es idempotente: registrar dos veces deja una sola de cada (las pruebas lo vuelven a
// llamar después de vaciar el registro).
import { Injectable, type OnModuleInit } from '@nestjs/common';
import type {
  EmitirRecetaAlFinalizar,
  ReglaRecetaConAlMenosUnItem,
} from '../../../../application/services/clinica/emitir-receta-al-finalizar';
import type { RecetaEnDetalleDeAtencion } from '../../../../application/services/clinica/receta-en-detalle-de-atencion';
import type { RegistroDeExtensionesDeFinalizacion } from '../../../../domain/ports/out/clinica/extensiones-finalizacion-atencion.port';

@Injectable()
export class RegistroDeExtensionesDeReceta implements OnModuleInit {
  constructor(
    private readonly registro: RegistroDeExtensionesDeFinalizacion,
    private readonly regla: ReglaRecetaConAlMenosUnItem,
    private readonly efecto: EmitirRecetaAlFinalizar,
    private readonly complemento: RecetaEnDetalleDeAtencion,
  ) {}

  onModuleInit(): void {
    this.registrar();
  }

  registrar(): void {
    if (!this.registro.reglas().includes(this.regla)) this.registro.registrarRegla(this.regla);
    if (!this.registro.efectos().includes(this.efecto)) this.registro.registrarEfecto(this.efecto);
    if (!this.registro.complementosDeDetalle().includes(this.complemento)) {
      this.registro.registrarComplementoDeDetalle(this.complemento);
    }
  }
}
