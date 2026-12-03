// Feature M1-012
// Doble en memoria del acceso a datos de los consentimientos. Reproduce lo que hace la base: filtro por
// clínica, el borrado en cascada SOLO con el borrador de su atención y el rollback de la transacción
// (`guardar`). Como el puerto real, no tiene operaciones de cambio ni de borrado (FR-003).
import {
  resumenDe,
  type ConsentimientoInformado,
  type ResumenDeConsentimiento,
} from '../../src/domain/model/clinica/consentimiento-informado';
import type { ConsentimientoRepositoryPort } from '../../src/domain/ports/out/clinica/consentimiento.repository.port';

export class AlmacenConsentimientos {
  consentimientos: ConsentimientoInformado[] = [];
  /** Cuántas veces se escribió (para probar que un rechazo no escribe nada). */
  escrituras = 0;

  /** Para `TransaccionMemoria.registrar`: copia y restaura el almacén. */
  guardar(): () => void {
    const copia = [...this.consentimientos];
    return () => {
      this.consentimientos = copia;
    };
  }

  /** ON DELETE CASCADE: los consentimientos se van con el borrador de su atención. */
  alDescartarAtencion(atencionId: string): void {
    this.consentimientos = this.consentimientos.filter((c) => c.atencionId !== atencionId);
  }
}

export class ConsentimientosMemoria implements ConsentimientoRepositoryPort {
  constructor(private readonly almacen: AlmacenConsentimientos) {}

  async crear(consentimiento: ConsentimientoInformado): Promise<void> {
    this.almacen.escrituras += 1;
    this.almacen.consentimientos.push(consentimiento);
  }

  async buscar(
    clinicaId: string,
    consentimientoId: string,
  ): Promise<ConsentimientoInformado | null> {
    return (
      this.almacen.consentimientos.find(
        (c) => c.id === consentimientoId && c.clinicaId === clinicaId,
      ) ?? null
    );
  }

  async listarPorAtencion(
    clinicaId: string,
    atencionId: string,
  ): Promise<ResumenDeConsentimiento[]> {
    return this.almacen.consentimientos
      .filter((c) => c.clinicaId === clinicaId && c.atencionId === atencionId)
      .map(resumenDe);
  }

  async contarPorAtencion(clinicaId: string, atencionId: string): Promise<number> {
    return this.almacen.consentimientos.filter(
      (c) => c.clinicaId === clinicaId && c.atencionId === atencionId,
    ).length;
  }
}
