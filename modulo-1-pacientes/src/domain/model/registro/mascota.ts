// Feature M1-004
// Feature M1-005
// Feature M1-009
// Mascota: el paciente. La historia clínica sigue al animal, no al tutor (BR-001): cambiar de tutor
// no toca su número de historia ni sus datos. Pertenece a una sola clínica y nunca se borra. Una
// fallecida no se edita (FR-005; el fallecimiento lo registra M1-005 con `registrarFallecimiento`,
// irreversible). Inmutable: cada cambio
// devuelve una mascota nueva; `version` es la leída y el acceso a datos la incrementa al guardar.
// Las alertas (alergias, condiciones crónicas, comportamiento) son datos de la ficha (FR-004).
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';
import { MascotaFallecidaError } from '../../errors/mascota-fallecida.error';
import { esDecimalTexto, formatearDecimal } from '../shared/decimal-texto';
import { esFechaYmd } from '../shared/fechas';
import { Fallecimiento, type EntradaDeFallecimiento } from './fallecimiento';

export const SEXOS = ['MACHO', 'HEMBRA', 'DESCONOCIDO'] as const;
export type Sexo = (typeof SEXOS)[number];
export const TAMANOS = ['PEQUENO', 'MEDIANO', 'GRANDE', 'GIGANTE', 'NO_APLICA'] as const;
export type Tamano = (typeof TAMANOS)[number];
export type EstadoMascota = 'ACTIVA' | 'FALLECIDA';

export const LARGO_MAXIMO_NOMBRE_MASCOTA = 100;
export const LARGO_MAXIMO_COLOR = 50;
export const LARGO_MAXIMO_ALERTA = 500;
export const PATRON_MICROCHIP = /^\d{15}$/;
export const PESO_MINIMO_KG = '0.01';
export const PESO_MAXIMO_KG = '999.99';

/** Lo que la recepcionista escribe de una mascota. Todo llega sin validar. */
export interface DatosEditablesDeMascota {
  nombre: unknown;
  especieId: unknown;
  razaId?: unknown;
  sexo: unknown;
  fechaNacimiento?: unknown;
  fechaNacimientoEstimada?: unknown;
  color?: unknown;
  microchip?: unknown;
  esterilizado: unknown;
  tamano: unknown;
  pesoKg?: unknown;
  alergias?: unknown;
  condicionesCronicas?: unknown;
  alertaComportamiento?: unknown;
}

export interface NuevaMascota extends DatosEditablesDeMascota {
  id: string;
  clinicaId: string;
  tutorId: string;
  /** `HC-000124`, ya asignado con el contador transaccional (FR-002). */
  numeroHistoria: string;
}

export interface DatosMascota {
  id: string;
  clinicaId: string;
  tutorId: string;
  numeroHistoria: string;
  nombre: string;
  especieId: string;
  razaId: string | null;
  sexo: Sexo;
  /** `YYYY-MM-DD`. */
  fechaNacimiento: string | null;
  fechaNacimientoEstimada: boolean;
  color: string | null;
  microchip: string | null;
  esterilizado: boolean;
  tamano: Tamano;
  /** Texto decimal con 2 decimales (`"12.00"`). */
  pesoKg: string | null;
  alergias: string | null;
  condicionesCronicas: string | null;
  alertaComportamiento: string | null;
  estado: EstadoMascota;
  /** Solo con estado `FALLECIDA` (M1-005). Ausente = sin fallecimiento. */
  fallecimiento?: Fallecimiento | null;
  version: number;
  actualizadoEn: Date | null;
}

export type TipoDeAlerta = 'ALERGIA' | 'CONDICION_CRONICA' | 'COMPORTAMIENTO';

export interface AlertaDelPaciente {
  tipo: TipoDeAlerta;
  descripcion: string;
}

export interface EdadDeMascota {
  anios: number;
  meses: number;
  /** La fecha de nacimiento es estimada: se muestra «aprox.». */
  aproximada: boolean;
}

/** Texto opcional: vacío o ausente = nulo; si no es texto, es un problema. */
function textoOpcional(
  valor: unknown,
  campo: string,
  maximo: number,
  problemas: DetalleError[],
): string | null {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== 'string') {
    problemas.push({ campo, problema: 'Debe ser texto' });
    return null;
  }
  const limpio = valor.trim();
  if (limpio === '') return null;
  if (limpio.length > maximo) problemas.push({ campo, problema: `Máximo ${maximo} caracteres` });
  return limpio;
}

function idObligatorio(valor: unknown, campo: string, problemas: DetalleError[]): string {
  if (typeof valor !== 'string' || valor.trim() === '') {
    problemas.push({ campo, problema: 'Es obligatorio' });
    return '';
  }
  return valor.trim();
}

function opcionDeLista<T extends string>(
  valor: unknown,
  opciones: readonly T[],
  campo: string,
  problemas: DetalleError[],
): T {
  if (typeof valor !== 'string' || !(opciones as readonly string[]).includes(valor)) {
    problemas.push({
      campo,
      problema:
        valor === undefined || valor === null ? 'Es obligatorio' : `Use ${opciones.join(', ')}`,
    });
    return opciones[0];
  }
  return valor as T;
}

interface CamposValidados {
  nombre: string;
  especieId: string;
  razaId: string | null;
  sexo: Sexo;
  fechaNacimiento: string | null;
  fechaNacimientoEstimada: boolean;
  color: string | null;
  microchip: string | null;
  esterilizado: boolean;
  tamano: Tamano;
  pesoKg: string | null;
  alergias: string | null;
  condicionesCronicas: string | null;
  alertaComportamiento: string | null;
}

/** Valida todo junto (FR-003) y devuelve los campos limpios, o lanza `DATOS_INVALIDOS` con todos los problemas. */
function validar(datos: DatosEditablesDeMascota, hoy: string): CamposValidados {
  const problemas: DetalleError[] = [];

  const nombre = textoOpcional(datos.nombre, 'nombre', LARGO_MAXIMO_NOMBRE_MASCOTA, problemas);
  if (nombre === null && !problemas.some((p) => p.campo === 'nombre')) {
    problemas.push({ campo: 'nombre', problema: 'El nombre es obligatorio' });
  }
  const especieId = idObligatorio(datos.especieId, 'especieId', problemas);
  let razaId: string | null = null;
  if (datos.razaId !== undefined && datos.razaId !== null && datos.razaId !== '') {
    razaId = idObligatorio(datos.razaId, 'razaId', problemas) || null;
  }
  const sexo = opcionDeLista(datos.sexo, SEXOS, 'sexo', problemas);
  const tamano = opcionDeLista(datos.tamano, TAMANOS, 'tamano', problemas);

  let fechaNacimiento: string | null = null;
  if (datos.fechaNacimiento !== undefined && datos.fechaNacimiento !== null) {
    if (!esFechaYmd(datos.fechaNacimiento)) {
      problemas.push({
        campo: 'fechaNacimiento',
        problema: 'Use una fecha real con formato AAAA-MM-DD',
      });
    } else if (datos.fechaNacimiento > hoy) {
      problemas.push({
        campo: 'fechaNacimiento',
        problema: 'La fecha de nacimiento no puede ser futura',
      });
    } else {
      fechaNacimiento = datos.fechaNacimiento;
    }
  }

  let fechaNacimientoEstimada = false;
  if (datos.fechaNacimientoEstimada !== undefined && datos.fechaNacimientoEstimada !== null) {
    if (typeof datos.fechaNacimientoEstimada === 'boolean') {
      fechaNacimientoEstimada = datos.fechaNacimientoEstimada;
    } else {
      problemas.push({ campo: 'fechaNacimientoEstimada', problema: 'Debe ser verdadero o falso' });
    }
  }

  const color = textoOpcional(datos.color, 'color', LARGO_MAXIMO_COLOR, problemas);

  const microchip = textoOpcional(datos.microchip, 'microchip', 30, problemas);
  if (microchip !== null && !PATRON_MICROCHIP.test(microchip)) {
    problemas.push({
      campo: 'microchip',
      problema: 'El microchip debe tener exactamente 15 dígitos',
    });
  }

  let esterilizado = false;
  if (typeof datos.esterilizado === 'boolean') esterilizado = datos.esterilizado;
  else {
    problemas.push({
      campo: 'esterilizado',
      problema:
        datos.esterilizado === undefined || datos.esterilizado === null
          ? 'Es obligatorio'
          : 'Debe ser verdadero o falso',
    });
  }

  let pesoKg: string | null = null;
  if (datos.pesoKg !== undefined && datos.pesoKg !== null && datos.pesoKg !== '') {
    if (
      esDecimalTexto(datos.pesoKg, {
        maxDecimales: 2,
        permitirCero: false,
        minimo: PESO_MINIMO_KG,
        maximo: PESO_MAXIMO_KG,
      })
    ) {
      pesoKg = formatearDecimal(datos.pesoKg, 2);
    } else {
      problemas.push({
        campo: 'pesoKg',
        problema: `El peso debe ser un texto decimal entre ${PESO_MINIMO_KG} y ${PESO_MAXIMO_KG} kg, con hasta 2 decimales`,
      });
    }
  }

  const alergias = textoOpcional(datos.alergias, 'alergias', LARGO_MAXIMO_ALERTA, problemas);
  const condicionesCronicas = textoOpcional(
    datos.condicionesCronicas,
    'condicionesCronicas',
    LARGO_MAXIMO_ALERTA,
    problemas,
  );
  const alertaComportamiento = textoOpcional(
    datos.alertaComportamiento,
    'alertaComportamiento',
    LARGO_MAXIMO_ALERTA,
    problemas,
  );

  if (problemas.length > 0) throw new DatosInvalidosError(problemas);
  return {
    nombre: nombre ?? '',
    especieId,
    razaId,
    sexo,
    fechaNacimiento,
    // La marca de «estimada» solo tiene sentido con una fecha.
    fechaNacimientoEstimada: fechaNacimiento === null ? false : fechaNacimientoEstimada,
    color,
    microchip,
    esterilizado,
    tamano,
    pesoKg,
    alergias,
    condicionesCronicas,
    alertaComportamiento,
  };
}

/** Años y meses cumplidos entre `YYYY-MM-DD` de nacimiento y `YYYY-MM-DD` de hoy. */
export function calcularEdad(
  fechaNacimiento: string,
  hoy: string,
): { anios: number; meses: number } {
  const [an, mn, dn] = fechaNacimiento.split('-').map(Number);
  const [ah, mh, dh] = hoy.split('-').map(Number);
  let meses = (ah - an) * 12 + (mh - mn);
  if (dh < dn) meses -= 1;
  if (meses < 0) meses = 0;
  return { anios: Math.floor(meses / 12), meses: meses % 12 };
}

export class Mascota {
  readonly id: string;
  readonly clinicaId: string;
  readonly tutorId: string;
  readonly numeroHistoria: string;
  readonly nombre: string;
  readonly especieId: string;
  readonly razaId: string | null;
  readonly sexo: Sexo;
  readonly fechaNacimiento: string | null;
  readonly fechaNacimientoEstimada: boolean;
  readonly color: string | null;
  readonly microchip: string | null;
  readonly esterilizado: boolean;
  readonly tamano: Tamano;
  readonly pesoKg: string | null;
  readonly alergias: string | null;
  readonly condicionesCronicas: string | null;
  readonly alertaComportamiento: string | null;
  readonly estado: EstadoMascota;
  readonly fallecimiento: Fallecimiento | null;
  readonly version: number;
  readonly actualizadoEn: Date | null;

  constructor(datos: DatosMascota) {
    this.id = datos.id;
    this.clinicaId = datos.clinicaId;
    this.tutorId = datos.tutorId;
    this.numeroHistoria = datos.numeroHistoria;
    this.nombre = datos.nombre;
    this.especieId = datos.especieId;
    this.razaId = datos.razaId;
    this.sexo = datos.sexo;
    this.fechaNacimiento = datos.fechaNacimiento;
    this.fechaNacimientoEstimada = datos.fechaNacimientoEstimada;
    this.color = datos.color;
    this.microchip = datos.microchip;
    this.esterilizado = datos.esterilizado;
    this.tamano = datos.tamano;
    this.pesoKg = datos.pesoKg;
    this.alergias = datos.alergias;
    this.condicionesCronicas = datos.condicionesCronicas;
    this.alertaComportamiento = datos.alertaComportamiento;
    this.estado = datos.estado;
    this.fallecimiento = datos.fallecimiento ?? null;
    this.version = datos.version;
    this.actualizadoEn = datos.actualizadoEn;
  }

  /** Valida los datos sin crear nada (el caso de uso lo hace antes de gastar un número de historia). */
  static validar(datos: DatosEditablesDeMascota, hoy: string): void {
    validar(datos, hoy);
  }

  /** Alta (escenario «Registro»): nace `ACTIVA`. `hoy` es `YYYY-MM-DD` en la zona de la clínica. */
  static crear(nueva: NuevaMascota, hoy: string, ahora: Date): Mascota {
    const campos = validar(nueva, hoy);
    return new Mascota({
      id: nueva.id,
      clinicaId: nueva.clinicaId,
      tutorId: nueva.tutorId,
      numeroHistoria: nueva.numeroHistoria,
      ...campos,
      estado: 'ACTIVA',
      version: 1,
      actualizadoEn: ahora,
    });
  }

  /** Edición (FR-001): reemplaza los datos y las alertas. Una fallecida no se edita (FR-005). */
  conDatos(datos: DatosEditablesDeMascota, hoy: string, ahora: Date): Mascota {
    this.exigirActiva();
    const campos = validar(datos, hoy);
    return new Mascota({ ...this.datos(), ...campos, actualizadoEn: ahora });
  }

  /** FR-006: el mismo animal, con la misma historia, pasa a otro tutor. */
  conTutor(tutorId: string, ahora: Date): Mascota {
    this.exigirActiva();
    return new Mascota({ ...this.datos(), tutorId, actualizadoEn: ahora });
  }

  /**
   * M1-005 (FR-001 a FR-004, BR-001): pasa a `FALLECIDA` con su fecha, causa y responsable. Una
   * fallecida no vuelve a registrarse (`MASCOTA_FALLECIDA`). `hoy` es `YYYY-MM-DD` en la zona de la
   * clínica; `ahora` es el instante del registro.
   */
  registrarFallecimiento(
    entrada: EntradaDeFallecimiento,
    registradoPor: string,
    hoy: string,
    ahora: Date,
  ): Mascota {
    this.exigirActiva();
    const fallecimiento = Fallecimiento.registrar(entrada, {
      fechaNacimiento: this.fechaNacimiento,
      hoy,
      registradoPor,
      registradoEn: ahora,
    });
    return new Mascota({
      ...this.datos(),
      estado: 'FALLECIDA',
      fallecimiento,
      actualizadoEn: ahora,
    });
  }

  /**
   * M1-009 (FR-005, escenario «Peso actualizado»): la ficha toma el peso del examen físico de la
   * atención que se finaliza. A diferencia de `conDatos`, no exige que esté activa: una atención en
   * borrador de una mascota que falleció después (por ejemplo, una eutanasia) se finaliza igual y
   * su peso es el último conocido. El peso ya viene validado (texto decimal de 0,01 a 999,99).
   */
  conPeso(pesoKg: string, ahora: Date): Mascota {
    return new Mascota({
      ...this.datos(),
      pesoKg: formatearDecimal(pesoKg, 2),
      actualizadoEn: ahora,
    });
  }

  exigirActiva(): void {
    if (this.estado === 'FALLECIDA') throw new MascotaFallecidaError();
  }

  get fallecida(): boolean {
    return this.estado === 'FALLECIDA';
  }

  /** FR-004: una alerta por cada dato de alerta escrito. */
  get alertas(): AlertaDelPaciente[] {
    const alertas: AlertaDelPaciente[] = [];
    if (this.alergias) alertas.push({ tipo: 'ALERGIA', descripcion: this.alergias });
    if (this.condicionesCronicas) {
      alertas.push({ tipo: 'CONDICION_CRONICA', descripcion: this.condicionesCronicas });
    }
    if (this.alertaComportamiento) {
      alertas.push({ tipo: 'COMPORTAMIENTO', descripcion: this.alertaComportamiento });
    }
    return alertas;
  }

  /** Caso límite: la edad sale de la fecha de nacimiento; si es estimada se muestra «aprox.». */
  edad(hoy: string): EdadDeMascota | null {
    if (this.fechaNacimiento === null) return null;
    return {
      ...calcularEdad(this.fechaNacimiento, hoy),
      aproximada: this.fechaNacimientoEstimada,
    };
  }

  private datos(): DatosMascota {
    return { ...this };
  }
}
