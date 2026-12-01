// Feature M1-001
// Dobles en memoria de los puertos del catálogo (especies, razas, esquemas y dosis): las pruebas
// unitarias y e2e no usan Prisma. Reproducen lo que hace la base: filtro por clínica, unicidad del
// código de especie y del nombre de raza (sin distinguir mayúsculas), control de versión y
// rollback de la transacción (`AlmacenCatalogos.guardar`, para `TransaccionMemoria.registrar`).
import { EspecieDuplicadaError } from '../../src/domain/errors/especie-duplicada.error';
import { RazaDuplicadaError } from '../../src/domain/errors/raza-duplicada.error';
import { VersionEnConflictoError } from '../../src/domain/errors/error-dominio';
import { Especie } from '../../src/domain/model/catalogos/especie';
import {
  DosisEsquema,
  type CabeceraEsquema,
} from '../../src/domain/model/catalogos/esquema-vacunacion';
import { claveDeNombreDeRaza, Raza } from '../../src/domain/model/catalogos/raza';
import type { EspecieRepositoryPort } from '../../src/domain/ports/out/catalogos/especie.repository.port';
import type { EsquemaDosisRepositoryPort } from '../../src/domain/ports/out/catalogos/esquema-dosis.repository.port';
import type {
  CabeceraEsquemaLeida,
  EsquemaVacunacionRepositoryPort,
} from '../../src/domain/ports/out/catalogos/esquema-vacunacion.repository.port';
import type { RazaRepositoryPort } from '../../src/domain/ports/out/catalogos/raza.repository.port';
import type { GeneradorIdPort } from '../../src/domain/ports/out/generador-id.port';
import type { ContextoTransaccion } from '../../src/domain/ports/out/transaccion.port';

interface FilaDosis {
  clinicaId: string;
  esquemaId: string;
  dosis: DosisEsquema;
}

interface FilaEsquema extends CabeceraEsquemaLeida {
  actualizadoPor: string;
}

export class AlmacenCatalogos {
  especies = new Map<string, Especie>();
  razas = new Map<string, Raza>();
  esquemas = new Map<string, FilaEsquema>();
  dosis = new Map<string, FilaDosis>();
  /** Cuántas siembras llegaron al acceso a datos (para probar que no se repite sin necesidad). */
  siembras = 0;
  /** Para probar la atomicidad: falla DESPUÉS de haber guardado la cabecera del esquema. */
  falloAlGuardarDosis: Error | null = null;
  /** Cuántos `guardar` de especie/raza/esquema devuelven `false` (otra persona se adelantó). */
  conflictosPendientes = 0;

  /** Para `TransaccionMemoria.registrar`: copia y restaura el almacén. */
  guardar(): () => void {
    const especies = new Map(this.especies);
    const razas = new Map(this.razas);
    const esquemas = new Map(this.esquemas);
    const dosis = new Map(this.dosis);
    return () => {
      this.especies = especies;
      this.razas = razas;
      this.esquemas = esquemas;
      this.dosis = dosis;
    };
  }

  /** `true` una vez por cada conflicto simulado pendiente. */
  consumirConflicto(): boolean {
    if (this.conflictosPendientes <= 0) return false;
    this.conflictosPendientes -= 1;
    return true;
  }
}

export class EspeciesMemoria implements EspecieRepositoryPort {
  constructor(private readonly almacen: AlmacenCatalogos) {}

  async listar(clinicaId: string): Promise<Especie[]> {
    return [...this.almacen.especies.values()]
      .filter((e) => e.clinicaId === clinicaId)
      .sort((a, b) => a.nombre.localeCompare(b.nombre) || a.id.localeCompare(b.id));
  }

  async buscar(clinicaId: string, especieId: string): Promise<Especie | null> {
    const e = this.almacen.especies.get(especieId);
    return e && e.clinicaId === clinicaId ? e : null;
  }

  async crear(especie: Especie): Promise<void> {
    const repetida = [...this.almacen.especies.values()].some(
      (e) => e.clinicaId === especie.clinicaId && e.codigo === especie.codigo,
    );
    if (repetida) throw new EspecieDuplicadaError();
    this.almacen.especies.set(especie.id, especie);
  }

  async guardar(especie: Especie): Promise<boolean> {
    const actual = this.almacen.especies.get(especie.id);
    if (!actual || actual.clinicaId !== especie.clinicaId || actual.version !== especie.version)
      return false;
    if (this.almacen.consumirConflicto()) return false;
    this.almacen.especies.set(especie.id, new Especie({ ...especie, version: actual.version + 1 }));
    return true;
  }

  async sembrar(especies: Especie[]): Promise<void> {
    this.almacen.siembras += 1;
    for (const e of especies) {
      const existe = [...this.almacen.especies.values()].some(
        (x) => x.clinicaId === e.clinicaId && x.codigo === e.codigo,
      );
      if (!existe) this.almacen.especies.set(e.id, e);
    }
  }
}

export class RazasMemoria implements RazaRepositoryPort {
  constructor(private readonly almacen: AlmacenCatalogos) {}

  async listar(clinicaId: string): Promise<Raza[]> {
    return [...this.almacen.razas.values()]
      .filter((r) => r.clinicaId === clinicaId)
      .sort((a, b) => a.nombre.localeCompare(b.nombre) || a.id.localeCompare(b.id));
  }

  async buscar(clinicaId: string, razaId: string): Promise<Raza | null> {
    const r = this.almacen.razas.get(razaId);
    return r && r.clinicaId === clinicaId ? r : null;
  }

  async existeNombre(
    clinicaId: string,
    especieId: string,
    nombre: string,
    exceptoRazaId: string | null,
  ): Promise<boolean> {
    return [...this.almacen.razas.values()].some(
      (r) =>
        r.clinicaId === clinicaId &&
        r.especieId === especieId &&
        r.id !== exceptoRazaId &&
        claveDeNombreDeRaza(r.nombre) === claveDeNombreDeRaza(nombre),
    );
  }

  /** La base: índice único (clinica_id, especie_id, lower(nombre)). */
  private asegurarUnica(raza: Raza): void {
    const repetida = [...this.almacen.razas.values()].some(
      (r) =>
        r.id !== raza.id &&
        r.clinicaId === raza.clinicaId &&
        r.especieId === raza.especieId &&
        claveDeNombreDeRaza(r.nombre) === claveDeNombreDeRaza(raza.nombre),
    );
    if (repetida) throw new RazaDuplicadaError();
  }

  async crear(raza: Raza): Promise<void> {
    this.asegurarUnica(raza);
    this.almacen.razas.set(raza.id, raza);
  }

  async guardar(raza: Raza): Promise<boolean> {
    const actual = this.almacen.razas.get(raza.id);
    if (!actual || actual.clinicaId !== raza.clinicaId || actual.version !== raza.version)
      return false;
    if (this.almacen.consumirConflicto()) return false;
    this.asegurarUnica(raza);
    this.almacen.razas.set(raza.id, new Raza({ ...raza, version: actual.version + 1 }));
    return true;
  }
}

export class EsquemasMemoria implements EsquemaVacunacionRepositoryPort {
  /** Hora que se guarda como `actualizadoEn` (controlable en las pruebas). */
  ahora: () => Date = () => new Date();

  constructor(private readonly almacen: AlmacenCatalogos) {}

  async buscarPorEspecie(
    clinicaId: string,
    especieId: string,
  ): Promise<CabeceraEsquemaLeida | null> {
    const fila = [...this.almacen.esquemas.values()].find(
      (e) => e.clinicaId === clinicaId && e.especieId === especieId,
    );
    if (!fila) return null;
    const { actualizadoPor: _autor, ...cabecera } = fila;
    return { ...cabecera };
  }

  async crear(cabecera: CabeceraEsquema, actorId: string, _tx: ContextoTransaccion): Promise<void> {
    const repetido = [...this.almacen.esquemas.values()].some(
      (e) => e.clinicaId === cabecera.clinicaId && e.especieId === cabecera.especieId,
    );
    if (repetido) throw new VersionEnConflictoError();
    this.almacen.esquemas.set(cabecera.id, {
      ...cabecera,
      actualizadoEn: this.ahora(),
      actualizadoPor: actorId,
    });
  }

  async guardar(
    cabecera: CabeceraEsquema,
    actorId: string,
    _tx: ContextoTransaccion,
  ): Promise<boolean> {
    const actual = this.almacen.esquemas.get(cabecera.id);
    if (!actual || actual.clinicaId !== cabecera.clinicaId || actual.version !== cabecera.version)
      return false;
    if (this.almacen.consumirConflicto()) return false;
    this.almacen.esquemas.set(cabecera.id, {
      ...actual,
      nombre: cabecera.nombre,
      version: actual.version + 1,
      actualizadoEn: this.ahora(),
      actualizadoPor: actorId,
    });
    return true;
  }

  autorDe(esquemaId: string): string | undefined {
    return this.almacen.esquemas.get(esquemaId)?.actualizadoPor;
  }
}

export class DosisMemoria implements EsquemaDosisRepositoryPort {
  constructor(private readonly almacen: AlmacenCatalogos) {}

  async listar(clinicaId: string, esquemaId: string): Promise<DosisEsquema[]> {
    return [...this.almacen.dosis.values()]
      .filter((f) => f.clinicaId === clinicaId && f.esquemaId === esquemaId)
      .map((f) => f.dosis)
      .sort((a, b) => a.orden - b.orden || a.dosisCodigo.localeCompare(b.dosisCodigo));
  }

  async guardar(
    clinicaId: string,
    esquemaId: string,
    dosis: readonly DosisEsquema[],
    _tx: ContextoTransaccion,
  ): Promise<void> {
    for (const d of dosis) {
      // La base: UNIQUE (esquema_id, codigo).
      const otra = [...this.almacen.dosis.values()].find(
        (f) =>
          f.esquemaId === esquemaId && f.dosis.dosisCodigo === d.dosisCodigo && f.dosis.id !== d.id,
      );
      if (otra) throw new Error('violación de esquema_dosis (esquema_id, codigo)');
      this.almacen.dosis.set(d.id, { clinicaId, esquemaId, dosis: d });
    }
    if (this.almacen.falloAlGuardarDosis) throw this.almacen.falloAlGuardarDosis;
  }
}

/** Ids predecibles para las pruebas unitarias. */
export class GeneradorIdSecuencial implements GeneradorIdPort {
  private contador = 0;
  nuevoId(): string {
    this.contador += 1;
    return `00000000-0000-4000-8000-${String(this.contador).padStart(12, '0')}`;
  }
}
