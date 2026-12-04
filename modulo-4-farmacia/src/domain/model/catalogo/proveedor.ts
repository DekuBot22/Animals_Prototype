// Feature M4-001
// Proveedor: empresa que vende a la clínica y recibe sus órdenes de compra por correo. Pertenece a
// una sola clínica, no se borra (se inactiva) y su NIT es único en la clínica. Inmutable: cada
// cambio devuelve un proveedor nuevo; `version` es la leída y el acceso a datos la incrementa al
// guardar.
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';
import { Nit } from './nit';

export const LARGO_MAXIMO_RAZON_SOCIAL = 200;
export const LARGO_MAXIMO_CONTACTO = 150;
export const LARGO_MAXIMO_EMAIL = 254;
export const LARGO_MAXIMO_DIRECCION = 200;
export const LARGO_MAXIMO_CIUDAD = 100;
export const DIAS_ENTREGA_MAXIMOS = 365;
export const PATRON_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PATRON_TELEFONO = /^\d{7,15}$/;

/** Lo que el administrador escribe de un proveedor. Todo llega sin validar. */
export interface DatosEditablesDeProveedor {
  nit: unknown;
  digitoVerificacion: unknown;
  razonSocial: unknown;
  contacto?: unknown;
  email?: unknown;
  telefono?: unknown;
  direccion?: unknown;
  ciudad?: unknown;
  diasEntrega?: unknown;
}

export interface NuevoProveedor extends DatosEditablesDeProveedor {
  id: string;
  clinicaId: string;
}

export interface DatosProveedor {
  id: string;
  clinicaId: string;
  nit: Nit;
  razonSocial: string;
  contacto: string | null;
  email: string | null;
  telefono: string | null;
  direccion: string | null;
  ciudad: string | null;
  diasEntrega: number | null;
  activo: boolean;
  version: number;
  actualizadoEn: Date | null;
}

/** Texto opcional: vacío, nulo o ausente = nulo; si no es texto, es un problema. */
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

function validar(datos: DatosEditablesDeProveedor) {
  const problemas: DetalleError[] = Nit.problemasDeCompletitud(datos.nit, datos.digitoVerificacion);

  const razonSocial = textoOpcional(
    datos.razonSocial,
    'razonSocial',
    LARGO_MAXIMO_RAZON_SOCIAL,
    problemas,
  );
  if (razonSocial === null && !problemas.some((p) => p.campo === 'razonSocial')) {
    problemas.push({ campo: 'razonSocial', problema: 'La razón social es obligatoria' });
  }

  const contacto = textoOpcional(datos.contacto, 'contacto', LARGO_MAXIMO_CONTACTO, problemas);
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

  let diasEntrega: number | null = null;
  if (datos.diasEntrega !== undefined && datos.diasEntrega !== null) {
    const d = datos.diasEntrega;
    if (typeof d !== 'number' || !Number.isInteger(d) || d < 0 || d > DIAS_ENTREGA_MAXIMOS) {
      problemas.push({
        campo: 'diasEntrega',
        problema: `Debe ser un entero entre 0 y ${DIAS_ENTREGA_MAXIMOS}`,
      });
    } else diasEntrega = d;
  }

  return {
    problemas,
    campos: {
      razonSocial: razonSocial ?? '',
      contacto,
      email,
      telefono,
      direccion,
      ciudad,
      diasEntrega,
    },
  };
}

/** Faltas de datos primero (`DATOS_INVALIDOS`, todas juntas); después el NIT (`NIT_INVALIDO`). */
function validarTodo(datos: DatosEditablesDeProveedor) {
  const { problemas, campos } = validar(datos);
  if (problemas.length > 0) throw new DatosInvalidosError(problemas);
  // Sin problemas de completitud, el NIT y su dígito son texto.
  const nit = Nit.validar(datos.nit as string, datos.digitoVerificacion as string);
  return { nit, ...campos };
}

export class Proveedor {
  readonly id: string;
  readonly clinicaId: string;
  readonly nit: Nit;
  readonly razonSocial: string;
  readonly contacto: string | null;
  readonly email: string | null;
  readonly telefono: string | null;
  readonly direccion: string | null;
  readonly ciudad: string | null;
  readonly diasEntrega: number | null;
  readonly activo: boolean;
  readonly version: number;
  readonly actualizadoEn: Date | null;

  constructor(datos: DatosProveedor) {
    this.id = datos.id;
    this.clinicaId = datos.clinicaId;
    this.nit = datos.nit;
    this.razonSocial = datos.razonSocial;
    this.contacto = datos.contacto;
    this.email = datos.email;
    this.telefono = datos.telefono;
    this.direccion = datos.direccion;
    this.ciudad = datos.ciudad;
    this.diasEntrega = datos.diasEntrega;
    this.activo = datos.activo;
    this.version = datos.version;
    this.actualizadoEn = datos.actualizadoEn;
  }

  /** Un proveedor nuevo nace activo (escenario «Crear»). */
  static crear(datos: NuevoProveedor, ahora: Date): Proveedor {
    const v = validarTodo(datos);
    return new Proveedor({
      id: datos.id,
      clinicaId: datos.clinicaId,
      nit: v.nit,
      razonSocial: v.razonSocial,
      contacto: v.contacto,
      email: v.email,
      telefono: v.telefono,
      direccion: v.direccion,
      ciudad: v.ciudad,
      diasEntrega: v.diasEntrega,
      activo: true,
      version: 1,
      actualizadoEn: ahora,
    });
  }

  /**
   * Reemplaza los datos editables y el estado: `activo` falso inactiva (escenario «Inactivar») y
   * verdadero reactiva (escenario «Reactivar»). Lo no enviado queda vacío.
   */
  conDatos(datos: DatosEditablesDeProveedor & { activo: unknown }, ahora: Date): Proveedor {
    const problemasActivo: DetalleError[] = [];
    if (typeof datos.activo !== 'boolean') {
      problemasActivo.push({ campo: 'activo', problema: 'Debe ser verdadero o falso' });
    }
    const { problemas, campos } = validar(datos);
    const todos = [...problemas, ...problemasActivo];
    if (todos.length > 0) throw new DatosInvalidosError(todos);
    const nit = Nit.validar(datos.nit as string, datos.digitoVerificacion as string);
    return new Proveedor({
      ...this,
      nit,
      ...campos,
      activo: datos.activo as boolean,
      actualizadoEn: ahora,
    });
  }
}
