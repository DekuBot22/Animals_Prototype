// Feature M1-012
// Enchufa M1-012 a la finalización de la atención (regla 9 del plan de plataforma), como hicieron
// M1-010 y M1-011: al arrancar el módulo (`onModuleInit`) registra en el registro neutro de M1-009,
// sin editar el código de esa feature,
//  - su regla `ReglaConsentimientoRequerido` (`registrarRegla`) y
//  - su complemento `ConsentimientosEnDetalleDeAtencion` (`registrarComplementoDeDetalle`): el campo
//    `consentimientos` del detalle de la atención.
// No registra ningún efecto: firmar un consentimiento no publica avisos.
// `registrar()` es idempotente: registrar dos veces deja una sola de cada una (las pruebas lo vuelven
// a llamar después de vaciar el registro).
import { Injectable, type OnModuleInit } from '@nestjs/common';
import type { ConsentimientosEnDetalleDeAtencion } from '../../../../application/services/clinica/consentimientos-en-detalle-de-atencion';
import type { ReglaConsentimientoRequerido } from '../../../../application/services/clinica/consentimiento-requerido-al-finalizar';
import type { RegistroDeExtensionesDeFinalizacion } from '../../../../domain/ports/out/clinica/extensiones-finalizacion-atencion.port';

@Injectable()
export class RegistroDeExtensionesDeConsentimiento implements OnModuleInit {
  constructor(
    private readonly registro: RegistroDeExtensionesDeFinalizacion,
    private readonly regla: ReglaConsentimientoRequerido,
    private readonly complemento: ConsentimientosEnDetalleDeAtencion,
  ) {}

  onModuleInit(): void {
    this.registrar();
  }

  registrar(): void {
    if (!this.registro.reglas().includes(this.regla)) this.registro.registrarRegla(this.regla);
    if (!this.registro.complementosDeDetalle().includes(this.complemento)) {
      this.registro.registrarComplementoDeDetalle(this.complemento);
    }
  }
}
