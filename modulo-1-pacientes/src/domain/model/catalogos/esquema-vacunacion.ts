// Feature M1-001
// Esquema de vacunación de una especie (FR-003, BR-001): las dosis con su código estable, edad
// mínima en semanas e intervalo en días. Se reemplaza completo en una sola operación; la dosis que
// desaparece se marca inactiva (nunca se borra) y conserva su id, para no romper el historial.
// Nada aquí recalcula próximas dosis ya registradas (FR-006): el cálculo es una función pura que
// usa quien aplica una vacuna, con el intervalo vigente en ese momento.
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';
import { DosisDuplicadaError } from '../../errors/dosis-duplicada.error';
import { nombreDeCatalogoValido } from './nombre-catalogo';

/** Decisión de implementación (por confirmar): el plan no fija el formato del código de dosis. */
export const PATRON_CODIGO_DOSIS = /^[A-Z0-9_]{2,30}$/;
export const MAXIMO_DOSIS_POR_ESQUEMA = 50;

export interface DatosDosis {
  id: string;
  /** Código estable: el que viaja en `VACUNA_APLICADA` y usa el carnet. */
  dosisCodigo: string;
  nombre: string;
  orden: number;
  edadMinimaSemanas: number;
  /** Días hasta la próxima dosis; nulo = última del esquema (no genera próxima dosis). */
  intervaloDias: number | null;
  activa: boolean;
}

export interface DosisSolicitada {
  dosisCodigo: string;
  nombre: string;
  orden: number;
  edadMinimaSemanas: number;
  intervaloDias?: number | null;
}

function esEntero(valor: unknown): valor is number {
  return typeof valor === 'number' && Number.isInteger(valor);
}

/** `YYYY-MM-DD` más `dias` días (calendario, sin zona horaria). */
export function sumarDias(fecha: string, dias: number): string {
  const [anio, mes, dia] = fecha.split('-').map(Number);
  const resultado = new Date(Date.UTC(anio, mes - 1, dia + dias));
  return resultado.toISOString().slice(0, 10);
}

export class DosisEsquema {
  readonly id: string;
  readonly dosisCodigo: string;
  readonly nombre: string;
  readonly orden: number;
  readonly edadMinimaSemanas: number;
  readonly intervaloDias: number | null;
  readonly activa: boolean;

  constructor(datos: DatosDosis) {
    this.id = datos.id;
    this.dosisCodigo = datos.dosisCodigo;
    this.nombre = datos.nombre;
    this.orden = datos.orden;
    this.edadMinimaSemanas = datos.edadMinimaSemanas;
    this.intervaloDias = datos.intervaloDias;
    this.activa = datos.activa;
  }

  /**
   * Caso límite: una dosis sin intervalo es la última del esquema y no genera próxima dosis. Con
   * intervalo, la próxima dosis es la fecha de aplicación más ese número de días.
   */
  proximaDosisDesde(fechaAplicacion: string): string | null {
    return this.intervaloDias === null ? null : sumarDias(fechaAplicacion, this.intervaloDias);
  }

  retirada(): DosisEsquema {
    return new DosisEsquema({ ...this, activa: false });
  }
}

export interface CabeceraEsquema {
  id: string;
  clinicaId: string;
  especieId: string;
  nombre: string;
  version: number;
}

export interface NuevoEsquema {
  id: string;
  clinicaId: string;
  especieId: string;
  nombre: string;
  dosis: DosisSolicitada[];
}

/** Valida cada dosis pedida y que ningún código se repita (`DOSIS_DUPLICADA`). */
function validarDosis(solicitadas: DosisSolicitada[]): Array<Omit<DatosDosis, 'id' | 'activa'>> {
  if (solicitadas.length > MAXIMO_DOSIS_POR_ESQUEMA) {
    throw new DatosInvalidosError([
      { campo: 'dosis', problema: `Máximo ${MAXIMO_DOSIS_POR_ESQUEMA} dosis por esquema` },
    ]);
  }
  const problemas: DetalleError[] = [];
  const validas = solicitadas.map((d, i) => {
    const campo = (nombre: string) => `dosis.${i}.${nombre}`;
    const dosisCodigo = d.dosisCodigo?.trim() ?? '';
    if (!PATRON_CODIGO_DOSIS.test(dosisCodigo)) {
      problemas.push({
        campo: campo('dosisCodigo'),
        problema: 'El código debe tener de 2 a 30 letras mayúsculas, dígitos o guiones bajos',
      });
    }
    let nombre = '';
    try {
      nombre = nombreDeCatalogoValido(d.nombre, campo('nombre'));
    } catch (error) {
      if (error instanceof DatosInvalidosError) problemas.push(...(error.detalles ?? []));
      else throw error;
    }
    if (!esEntero(d.orden) || d.orden < 1) {
      problemas.push({ campo: campo('orden'), problema: 'El orden debe ser un entero desde 1' });
    }
    if (!esEntero(d.edadMinimaSemanas) || d.edadMinimaSemanas < 0) {
      problemas.push({
        campo: campo('edadMinimaSemanas'),
        problema: 'La edad mínima debe ser un entero de semanas desde 0',
      });
    }
    const intervalo = d.intervaloDias ?? null;
    if (intervalo !== null && (!esEntero(intervalo) || intervalo < 1)) {
      problemas.push({
        campo: campo('intervaloDias'),
        problema: 'El intervalo debe ser un entero de días desde 1 (sin intervalo = última dosis)',
      });
    }
    return {
      dosisCodigo,
      nombre,
      orden: d.orden,
      edadMinimaSemanas: d.edadMinimaSemanas,
      intervaloDias: intervalo,
    };
  });
  if (problemas.length > 0) throw new DatosInvalidosError(problemas);

  const vistos = new Set<string>();
  for (const d of validas) {
    if (vistos.has(d.dosisCodigo)) throw new DosisDuplicadaError();
    vistos.add(d.dosisCodigo);
  }
  return validas;
}

export class EsquemaVacunacion {
  readonly id: string;
  readonly clinicaId: string;
  readonly especieId: string;
  readonly nombre: string;
  readonly version: number;
  /** Activas e inactivas, por orden y código. */
  readonly dosis: readonly DosisEsquema[];

  constructor(cabecera: CabeceraEsquema, dosis: readonly DosisEsquema[]) {
    this.id = cabecera.id;
    this.clinicaId = cabecera.clinicaId;
    this.especieId = cabecera.especieId;
    this.nombre = cabecera.nombre;
    this.version = cabecera.version;
    this.dosis = [...dosis].sort(
      (a, b) => a.orden - b.orden || a.dosisCodigo.localeCompare(b.dosisCodigo),
    );
  }

  static crear(nuevo: NuevoEsquema, nuevoId: () => string): EsquemaVacunacion {
    const nombre = nombreDeCatalogoValido(nuevo.nombre);
    const dosis = validarDosis(nuevo.dosis).map(
      (d) => new DosisEsquema({ ...d, id: nuevoId(), activa: true }),
    );
    return new EsquemaVacunacion(
      {
        id: nuevo.id,
        clinicaId: nuevo.clinicaId,
        especieId: nuevo.especieId,
        nombre,
        version: 1,
      },
      dosis,
    );
  }

  get cabecera(): CabeceraEsquema {
    return {
      id: this.id,
      clinicaId: this.clinicaId,
      especieId: this.especieId,
      nombre: this.nombre,
      version: this.version,
    };
  }

  dosisActivas(): DosisEsquema[] {
    return this.dosis.filter((d) => d.activa);
  }

  dosisPorCodigo(dosisCodigo: string): DosisEsquema | undefined {
    return this.dosis.find((d) => d.dosisCodigo === dosisCodigo);
  }

  /**
   * FR-003 / BR-001: el reemplazo conserva el id de la dosis con el mismo código (la reactiva si
   * estaba retirada) y marca inactivas las que ya no vienen. Nada se borra.
   */
  reemplazarCon(
    cambios: { nombre: string; dosis: DosisSolicitada[] },
    nuevoId: () => string,
  ): EsquemaVacunacion {
    const nombre = nombreDeCatalogoValido(cambios.nombre);
    const pedidas = validarDosis(cambios.dosis);
    const codigosPedidos = new Set(pedidas.map((d) => d.dosisCodigo));

    const vigentes = pedidas.map(
      (d) =>
        new DosisEsquema({
          ...d,
          id: this.dosisPorCodigo(d.dosisCodigo)?.id ?? nuevoId(),
          activa: true,
        }),
    );
    const retiradas = this.dosis
      .filter((d) => !codigosPedidos.has(d.dosisCodigo))
      .map((d) => d.retirada());

    return new EsquemaVacunacion({ ...this.cabecera, nombre }, [...vigentes, ...retiradas]);
  }
}
