// Feature M1-010
// El efecto de M1-010 en la finalización de la atención (puerto `EfectoFinalizacionAtencion` de
// M1-009, regla 9 del plan de plataforma): por cada línea de insumo de categoría vacuna crea la
// vacuna aplicada y escribe su aviso `VACUNA_APLICADA` en el outbox (FR-005, SC-002). Corre DENTRO de
// la transacción de la finalización, después de congelar los precios: si algo falla, la finalización
// completa se revierte (no hay vacuna aplicada sin atención finalizada ni aviso sin vacuna). Una
// atención con dos vacunas crea dos vacunas aplicadas y publica dos avisos.
import { DosisNoCorrespondeError } from '../../../domain/errors/dosis-no-corresponde.error';
import type { ContextoFinalizacionAtencion } from '../../../domain/model/clinica/contexto-finalizacion-atencion';
import {
  datosDeVacunaAplicada,
  lineasDeVacuna,
  VacunaAplicada,
} from '../../../domain/model/clinica/vacuna-aplicada';
import type { VacunaAplicadaEventosPort } from '../../../domain/ports/out/clinica/vacuna-aplicada-eventos.port';
import type { VacunaAplicadaRepositoryPort } from '../../../domain/ports/out/clinica/vacuna-aplicada.repository.port';
import type { EfectoFinalizacionAtencion } from '../../../domain/ports/out/clinica/extensiones-finalizacion-atencion.port';
import type { GeneradorIdPort } from '../../../domain/ports/out/generador-id.port';
import type { ContextoTransaccion } from '../../../domain/ports/out/transaccion.port';
import type { DosisDelEsquema } from './dosis-del-esquema';

export class CrearVacunasAplicadasAlFinalizar implements EfectoFinalizacionAtencion {
  constructor(
    private readonly vacunas: VacunaAplicadaRepositoryPort,
    private readonly eventos: VacunaAplicadaEventosPort,
    private readonly dosis: DosisDelEsquema,
    private readonly generadorId: GeneradorIdPort,
  ) {}

  async aplicar(contexto: ContextoFinalizacionAtencion, tx: ContextoTransaccion): Promise<void> {
    const lineas = lineasDeVacuna(contexto.insumos);
    if (lineas.length === 0) return;
    // Las dosis del esquema de la especie, activas o retiradas: una dosis que se retiró después de
    // agregar la línea sigue siendo la que se aplicó (BR-002).
    const delEsquema = await this.dosis.deLaEspecie(
      contexto.atencion.clinicaId,
      contexto.mascota.especieId,
      tx,
    );
    const zona = contexto.actor.zonaHoraria;
    for (const linea of lineas) {
      const dosis = delEsquema.find((d) => d.dosisCodigo === linea.dosisCodigo);
      if (!dosis) throw new DosisNoCorrespondeError();
      const vacuna = VacunaAplicada.desdeLinea(
        this.generadorId.nuevoId(),
        linea,
        dosis.nombre,
        contexto,
      );
      await this.vacunas.agregar(vacuna, tx);
      await this.eventos.vacunaAplicada(
        datosDeVacunaAplicada(
          vacuna,
          contexto.mascota,
          contexto.especieCodigo,
          contexto.tutor,
          zona,
        ),
        contexto.ahora,
        tx,
      );
    }
  }
}
