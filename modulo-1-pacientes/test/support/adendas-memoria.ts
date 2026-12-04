// Feature M1-014
// Doble en memoria del acceso a datos de las adendas. Reproduce lo que hace la base: filtro por clínica,
// la hora la pone la «base» (el reloj de la prueba, como `now()`), orden de la más antigua a la más
// reciente y, como el puerto real, ninguna operación de cambio ni de borrado (FR-003).
import { Adenda, type NuevaAdenda } from '../../src/domain/model/clinica/adenda';
import type { AdendaRepositoryPort } from '../../src/domain/ports/out/clinica/adenda.repository.port';
import type { RelojPort } from '../../src/domain/ports/out/reloj.port';

export class AlmacenAdendas {
  adendas: Adenda[] = [];
  /** Cuántas veces se escribió (para probar que un rechazo no escribe nada). */
  escrituras = 0;
}

export class AdendasMemoria implements AdendaRepositoryPort {
  constructor(
    private readonly almacen: AlmacenAdendas,
    private readonly reloj: RelojPort,
  ) {}

  async crear(nueva: NuevaAdenda): Promise<Adenda> {
    this.almacen.escrituras += 1;
    const adenda = new Adenda({ ...nueva, creadaEn: this.reloj.ahora() });
    this.almacen.adendas.push(adenda);
    return adenda;
  }

  async listarPorAtenciones(clinicaId: string, atencionIds: readonly string[]): Promise<Adenda[]> {
    return this.almacen.adendas
      .filter((a) => a.clinicaId === clinicaId && atencionIds.includes(a.atencionId))
      .sort(
        (a, b) =>
          a.creadaEn.getTime() - b.creadaEn.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
      );
  }
}
