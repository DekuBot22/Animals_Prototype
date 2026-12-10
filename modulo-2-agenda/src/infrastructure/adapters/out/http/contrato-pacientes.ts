// Feature M2-003
// Feature M2-005
// Feature M2-004
import {
  ESTADOS_MASCOTA,
  SEXOS_MASCOTA,
  TAMANOS_MASCOTA,
  TIPOS_ALERTA,
  TIPOS_DOCUMENTO,
  type DatosTutor,
  type FichaPaciente,
  type ResumenPaciente,
} from '../../../../domain/model/citas/ficha-paciente';
import { servicioAgendableDesde } from '../../../../domain/model/citas/servicio-agendable';
import { esCantidadTexto } from '../../../../domain/model/shared/decimal-texto';
import { esFechaYmd } from '../../../../domain/model/shared/fechas';
import { TAMANO_PAGINA_MAXIMO, type Pagina } from '../../../../domain/model/shared/paginacion';
import { PATRON_UUID } from '../../../../domain/model/shared/sobre-evento';
import type {
  DetalleServicio,
  ListaServicios,
  ResumenServicio,
} from '../../../../domain/ports/out/pacientes.port';

function contratoInvalido(campo: string): never {
  throw new Error(`Campo inválido en el contrato de Pacientes: ${campo}.`);
}

function objeto(valor: unknown, campo: string): Record<string, unknown> {
  if (valor === null || typeof valor !== 'object' || Array.isArray(valor)) contratoInvalido(campo);
  return valor as Record<string, unknown>;
}

function lista(valor: unknown, campo: string): unknown[] {
  if (!Array.isArray(valor)) contratoInvalido(campo);
  return valor;
}

function texto(valor: unknown, campo: string): string {
  if (typeof valor !== 'string') contratoInvalido(campo);
  return valor;
}

function textoONulo(valor: unknown, campo: string): string | null {
  return valor === null ? null : texto(valor, campo);
}

function uuid(valor: unknown, campo: string): string {
  const id = texto(valor, campo);
  if (!PATRON_UUID.test(id)) contratoInvalido(campo);
  return id;
}

function entero(valor: unknown, campo: string, minimo: number): number {
  if (typeof valor !== 'number' || !Number.isSafeInteger(valor) || valor < minimo)
    contratoInvalido(campo);
  return valor;
}

function booleano(valor: unknown, campo: string): boolean {
  if (typeof valor !== 'boolean') contratoInvalido(campo);
  return valor;
}

function opcion<T extends string>(valor: unknown, opciones: readonly T[], campo: string): T {
  const opcionValida = opciones.find((opcion) => opcion === valor);
  if (opcionValida === undefined) contratoInvalido(campo);
  return opcionValida;
}

function mascotaResumida(mascota: Record<string, unknown>): Omit<ResumenPaciente, 'tutor'> {
  const especie = objeto(mascota.especie, 'especie');
  return {
    mascotaId: uuid(mascota.mascotaId, 'mascotaId'),
    numeroHistoria: texto(mascota.numeroHistoria, 'numeroHistoria'),
    nombre: texto(mascota.nombre, 'nombre'),
    especie: {
      codigo: texto(especie.codigo, 'especie.codigo'),
      nombre: texto(especie.nombre, 'especie.nombre'),
    },
    raza: textoONulo(mascota.raza, 'raza'),
    tamano: opcion(mascota.tamano, TAMANOS_MASCOTA, 'tamano'),
    estado: opcion(mascota.estado, ESTADOS_MASCOTA, 'estado'),
  };
}

function tutorResumido(tutor: Record<string, unknown>): ResumenPaciente['tutor'] {
  return {
    tutorId: uuid(tutor.tutorId, 'tutorId'),
    nombre: texto(tutor.nombre, 'tutor.nombre'),
    tipoDocumento: opcion(tutor.tipoDocumento, TIPOS_DOCUMENTO, 'tipoDocumento'),
    numeroDocumento: texto(tutor.numeroDocumento, 'numeroDocumento'),
    telefono: textoONulo(tutor.telefono, 'telefono'),
  };
}

function tutorDeFicha(tutor: Record<string, unknown>): FichaPaciente['tutor'] {
  return {
    ...tutorResumido(tutor),
    email: textoONulo(tutor.email, 'email'),
    aceptaRecordatorios: booleano(tutor.aceptaRecordatorios, 'aceptaRecordatorios'),
  };
}

function paginacionDesde(datos: Record<string, unknown>, cantidadItems: number) {
  const pagina = entero(datos.pagina, 'pagina', 1);
  const tamanoPagina = entero(datos.tamanoPagina, 'tamanoPagina', 1);
  const total = entero(datos.total, 'total', 0);
  if (
    tamanoPagina > TAMANO_PAGINA_MAXIMO ||
    cantidadItems > tamanoPagina ||
    cantidadItems > total
  ) {
    contratoInvalido('paginación');
  }
  return { pagina, tamanoPagina, total };
}

export function paginaPacientesDesde(cuerpo: unknown): Pagina<ResumenPaciente> {
  const datos = objeto(cuerpo, 'página');
  const items = lista(datos.items, 'items');
  return {
    ...paginacionDesde(datos, items.length),
    items: items.map((item) => {
      const mascota = objeto(item, 'mascota');
      return { ...mascotaResumida(mascota), tutor: tutorResumido(objeto(mascota.tutor, 'tutor')) };
    }),
  };
}

export function fichaPacienteDesde(cuerpo: unknown): FichaPaciente {
  const datos = objeto(cuerpo, 'ficha');
  const mascota = objeto(datos.mascota, 'mascota');
  const { fechaNacimiento, pesoKg } = mascota;
  if (fechaNacimiento !== null && !esFechaYmd(fechaNacimiento)) contratoInvalido('fechaNacimiento');
  if (pesoKg !== null && !esCantidadTexto(pesoKg)) contratoInvalido('pesoKg');
  return {
    mascota: {
      ...mascotaResumida(mascota),
      sexo: opcion(mascota.sexo, SEXOS_MASCOTA, 'sexo'),
      fechaNacimiento,
      pesoKg,
      esterilizado: booleano(mascota.esterilizado, 'esterilizado'),
      alertas: lista(mascota.alertas, 'alertas').map((item) => {
        const alerta = objeto(item, 'alerta');
        return {
          tipo: opcion(alerta.tipo, TIPOS_ALERTA, 'alerta.tipo'),
          texto: texto(alerta.texto, 'alerta.texto'),
        };
      }),
    },
    tutor: tutorDeFicha(objeto(datos.tutor, 'tutor')),
  };
}

export function datosTutorDesde(cuerpo: unknown): DatosTutor {
  const tutor = objeto(cuerpo, 'tutor');
  return {
    ...tutorDeFicha(tutor),
    direccion: textoONulo(tutor.direccion, 'direccion'),
    ciudad: textoONulo(tutor.ciudad, 'ciudad'),
  };
}

export function resumenServicioDesde(cuerpo: unknown): ResumenServicio {
  const servicio = objeto(cuerpo, 'servicio');
  return {
    servicioId: uuid(servicio.servicioId, 'servicioId'),
    ...servicioAgendableDesde({
      codigo: texto(servicio.codigo, 'codigo'),
      nombre: texto(servicio.nombre, 'nombre'),
      duracionMin: entero(servicio.duracionMin, 'duracionMin', 1),
    }),
  };
}

export function detalleServicioDesde(cuerpo: unknown): DetalleServicio {
  const { servicioId: _servicioId, ...servicio } = resumenServicioDesde(cuerpo);
  return { ...servicio, agendable: booleano(objeto(cuerpo, 'servicio').agendable, 'agendable') };
}

export function listaServiciosDesde(cuerpo: unknown): ListaServicios {
  const datos = objeto(cuerpo, 'catálogo');
  const items = lista(datos.items, 'items').map(resumenServicioDesde);
  if ('pagina' in datos || 'tamanoPagina' in datos || 'total' in datos) {
    return { items, ...paginacionDesde(datos, items.length) };
  }
  return { items };
}
