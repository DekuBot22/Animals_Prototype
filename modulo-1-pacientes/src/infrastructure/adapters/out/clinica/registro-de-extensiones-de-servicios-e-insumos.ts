// Feature M1-010
// Enchufa M1-010 a la finalización de la atención (regla 9 del plan de plataforma): al arrancar el
// módulo (`onModuleInit`) registra su efecto `CrearVacunasAplicadasAlFinalizar` en el registro
// neutro de M1-009 (`registrarEfecto`), sin editar el código de esa feature. M1-010 no aporta
// reglas: lo que se valida (lote, dosis, próxima dosis) se valida al agregar la línea, y la regla
// «al menos un servicio» es de M1-009. `registrar()` es idempotente: registrar dos veces deja un solo
// efecto (las pruebas lo vuelven a llamar después de vaciar el registro).
import { Injectable, type OnModuleInit } from '@nestjs/common';
import type { CrearVacunasAplicadasAlFinalizar } from '../../../../application/services/clinica/crear-vacunas-aplicadas-al-finalizar';
import type { RegistroDeExtensionesDeFinalizacion } from '../../../../domain/ports/out/clinica/extensiones-finalizacion-atencion.port';

@Injectable()
export class RegistroDeExtensionesDeServiciosEInsumos implements OnModuleInit {
  constructor(
    private readonly registro: RegistroDeExtensionesDeFinalizacion,
    private readonly crearVacunas: CrearVacunasAplicadasAlFinalizar,
  ) {}

  onModuleInit(): void {
    this.registrar();
  }

  registrar(): void {
    if (!this.registro.efectos().includes(this.crearVacunas)) {
      this.registro.registrarEfecto(this.crearVacunas);
    }
  }
}
