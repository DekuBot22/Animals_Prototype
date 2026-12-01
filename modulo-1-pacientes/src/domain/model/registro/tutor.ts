// Feature M1-003
// Tutor: responsable y pagador de una o más mascotas (BR-001). Pertenece a una sola clínica
// (BR-002) y nunca se borra. M1 es el dueño de la autorización de recordatorios (BR-003), que solo
// cambia por una acción explícita (FR-004). Inmutable: cada cambio devuelve un tutor nuevo;
// `version` es la leída y el acceso a datos la incrementa al guardar.
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';
import { DocumentoIdentidad, type TipoDeDocumento } from './documento-identidad';

export const LARGO_MAXIMO_NOMBRES = 150;
export const LARGO_MAXIMO_APELLIDOS = 150;
export const LARGO_MAXIMO_EMAIL = 254;
export const LARGO_MAXIMO_DIRECCION = 200;
export const LARGO_MAXIMO_CIUDAD = 100;
export const PATRON_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PATRON_TELEFONO = /^\d{7,15}$/;

/** Lo que la recepcionista escribe de un tutor. Todo llega sin validar. */
export interface DatosEditablesDeTutor {
  tipoDocumento: unknown;
  numeroDocumento: unknown;
  nombres: unknown;
  apellidos?: unknown;
  email?: unknown;
  telefono?: unknown;
  direccion?: unknown;
  ciudad?: unknown;
  /** Al registrar, ausente = falso. Al editar, ausente = se conserva la actual (FR-004). */
  aceptaRecordatorios?: unknown;
}

export interface NuevoTutor extends DatosEditablesDeTutor {
  id: string;
  clinicaId: string;
}

export interface DatosTutor {
  id: string;
  clinicaId: string;
  documento: DocumentoIdentidad;
  nombres: string;
  apellidos: string | null;
  email: string | null;
  telefono: string | null;
  direccion: string | null;
  ciudad: string | null;
  aceptaRecordatorios: boolean;
  version: number;
  actualizadoEn: Date | null;
}

interface CamposValidados {
  nombres: string;
  apellidos: string | null;
  email: string | null;
  telefono: string | null;
  direccion: string | null;
  ciudad: string | null;
  aceptaRecordatorios: boolean | undefined;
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

function validarCampos(tipo: TipoDeDocumento | undefined, datos: DatosEditablesDeTutor) {
  const problemas: DetalleError[] = [];
  const esNit = tipo === 'NIT';

  const nombres = textoOpcional(datos.nombres, 'nombres', LARGO_MAXIMO_NOMBRES, problemas);
  if (nombres === null && !problemas.some((p) => p.campo === 'nombres')) {
    problemas.push({
      campo: 'nombres',
      problema: esNit ? 'La razón social es obligatoria' : 'Los nombres son obligatorios',
    });
  }

  const apellidos = textoOpcional(datos.apellidos, 'apellidos', LARGO_MAXIMO_APELLIDOS, problemas);
  if (esNit && apellidos !== null) {
    problemas.push({ campo: 'apellidos', problema: 'Un NIT lleva solo la razón social' });
  } else if (tipo !== undefined && !esNit && apellidos === null) {
    if (!problemas.some((p) => p.campo === 'apellidos')) {
      problemas.push({ campo: 'apellidos', problema: 'Los apellidos son obligatorios' });
    }
  }

  const correo = textoOpcional(datos.email, 'email', LARGO_MAXIMO_EMAIL, problemas);
  const email = correo === null ? null : correo.toLowerCase();
  if (email !== null && !PATRON_EMAIL.test(email)) {
    problemas.push({ campo: 'email', problema: 'El correo no tiene un formato válido' });
  }

  const telefono = textoOpcional(datos.telefono, 'telefono', 15, problemas);
  if (telefono !== null && !PATRON_TELEFONO.test(telefono)) {
    problemas.push({ campo: 'telefono', problema: 'El teléfono debe tener de 7 a 15 dígitos' });
  }

  const direccion = textoOpcional(datos.direccion, 'direccion', LARGO_MAXIMO_DIRECCION, problemas);
  const ciudad = textoOpcional(datos.ciudad, 'ciudad', LARGO_MAXIMO_CIUDAD, problemas);

  let aceptaRecordatorios: boolean | undefined;
  if (datos.aceptaRecordatorios !== undefined && datos.aceptaRecordatorios !== null) {
    if (typeof datos.aceptaRecordatorios === 'boolean') {
      aceptaRecordatorios = datos.aceptaRecordatorios;
    } else problemas.push({ campo: 'aceptaRecordatorios', problema: 'Debe ser verdadero o falso' });
  }

  const campos: CamposValidados = {
    nombres: nombres ?? '',
    apellidos,
    email,
    telefono,
    direccion,
    ciudad,
    aceptaRecordatorios,
  };
  return { campos, problemas };
}

/** Valida todo junto: faltas de datos primero (`DATOS_INVALIDOS`), después el formato del documento. */
function validar(datos: DatosEditablesDeTutor) {
  const faltas = DocumentoIdentidad.problemasDeCompletitud(
    datos.tipoDocumento,
    datos.numeroDocumento,
  );
  const tipo = faltas.some((f) => f.campo === 'tipoDocumento')
    ? undefined
    : (datos.tipoDocumento as TipoDeDocumento);
  const { campos, problemas } = validarCampos(tipo, datos);
  const todos = [...faltas, ...problemas];
  if (todos.length > 0) throw new DatosInvalidosError(todos);
  return { documento: DocumentoIdentidad.de(datos.tipoDocumento, datos.numeroDocumento), campos };
}

export class Tutor {
  readonly id: string;
  readonly clinicaId: string;
  readonly documento: DocumentoIdentidad;
  readonly nombres: string;
  readonly apellidos: string | null;
  readonly email: string | null;
  readonly telefono: string | null;
  readonly direccion: string | null;
  readonly ciudad: string | null;
  readonly aceptaRecordatorios: boolean;
  readonly version: number;
  readonly actualizadoEn: Date | null;

  constructor(datos: DatosTutor) {
    this.id = datos.id;
    this.clinicaId = datos.clinicaId;
    this.documento = datos.documento;
    this.nombres = datos.nombres;
    this.apellidos = datos.apellidos;
    this.email = datos.email;
    this.telefono = datos.telefono;
    this.direccion = datos.direccion;
    this.ciudad = datos.ciudad;
    this.aceptaRecordatorios = datos.aceptaRecordatorios;
    this.version = datos.version;
    this.actualizadoEn = datos.actualizadoEn;
  }

  /** Alta (escenarios «Registro», «Empresa como tutor»): sin autorización salvo que se marque (FR-004). */
  static crear(nuevo: NuevoTutor, ahora: Date): Tutor {
    const { documento, campos } = validar(nuevo);
    return new Tutor({
      id: nuevo.id,
      clinicaId: nuevo.clinicaId,
      documento,
      nombres: campos.nombres,
      apellidos: campos.apellidos,
      email: campos.email,
      telefono: campos.telefono,
      direccion: campos.direccion,
      ciudad: campos.ciudad,
      aceptaRecordatorios: campos.aceptaRecordatorios ?? false,
      version: 1,
      actualizadoEn: ahora,
    });
  }

  /** Edición: reemplaza los datos; la autorización ausente se conserva (nunca se retira sin decirlo). */
  conDatos(datos: DatosEditablesDeTutor, ahora: Date): Tutor {
    const { documento, campos } = validar(datos);
    return new Tutor({
      id: this.id,
      clinicaId: this.clinicaId,
      documento,
      nombres: campos.nombres,
      apellidos: campos.apellidos,
      email: campos.email,
      telefono: campos.telefono,
      direccion: campos.direccion,
      ciudad: campos.ciudad,
      aceptaRecordatorios: campos.aceptaRecordatorios ?? this.aceptaRecordatorios,
      version: this.version,
      actualizadoEn: ahora,
    });
  }

  /** Nombre o razón social tal como se muestra y viaja en el evento. */
  get nombre(): string {
    return this.apellidos === null ? this.nombres : `${this.nombres} ${this.apellidos}`;
  }

  /** FR-007: cambió nombre, documento, correo, teléfono o la autorización de recordatorios. */
  cambioElContactoRespectoDe(anterior: Tutor): boolean {
    return (
      this.nombres !== anterior.nombres ||
      this.apellidos !== anterior.apellidos ||
      !this.documento.igualA(anterior.documento) ||
      this.email !== anterior.email ||
      this.telefono !== anterior.telefono ||
      this.aceptaRecordatorios !== anterior.aceptaRecordatorios
    );
  }
}
