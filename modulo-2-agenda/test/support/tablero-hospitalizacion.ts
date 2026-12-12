// Feature M2-013
import type {
  DetalleHospitalizacion,
  TramoConsultado,
} from '../../src/domain/ports/out/hospitalizacion/consulta-hospitalizacion.repository.port';
import { FICHA_PACIENTE } from './pacientes';
import { SEDE_1, USUARIO_1 } from './tokens';

export const ESTANCIA_ID = 'f43bfbd0-2060-40ab-8b26-66354693022a';
export const JAULA_ID = 'f797c5d7-555d-4d2f-989e-cbc34da58981';
export const INGRESO_EN = new Date('2026-11-30T04:50:00Z');
export const AHORA_TABLERO = new Date('2026-11-30T05:10:00Z');
export const ZONA_TABLERO = 'America/Bogota';

export const TRAMO_TABLERO: TramoConsultado = {
  tramoId: '3a5107b4-eaa9-4336-a443-b4475bb271b6',
  jaulaId: JAULA_ID,
  jaulaCodigo: 'G-01',
  area: 'GENERAL',
  categoriaImpuesto: 'GENERAL',
  tarifaNoche: '85000.00',
  desde: INGRESO_EN,
  hasta: null,
  motivoTraslado: null,
};

export const ESTANCIA_TABLERO: DetalleHospitalizacion = {
  hospitalizacionId: ESTANCIA_ID,
  sedeId: SEDE_1,
  estado: 'ACTIVA',
  mascotaId: FICHA_PACIENTE.mascota.mascotaId,
  mascotaNombre: FICHA_PACIENTE.mascota.nombre,
  especieNombre: FICHA_PACIENTE.mascota.especie.nombre,
  alertas: FICHA_PACIENTE.mascota.alertas,
  tutorId: FICHA_PACIENTE.tutor.tutorId,
  tutorNombre: FICHA_PACIENTE.tutor.nombre,
  tutorTipoDocumento: FICHA_PACIENTE.tutor.tipoDocumento,
  tutorNumeroDocumento: FICHA_PACIENTE.tutor.numeroDocumento,
  veterinarioId: USUARIO_1,
  veterinarioNombre: 'Dra. Ana',
  ingresoEn: INGRESO_EN,
  infeccioso: true,
  requiereAlta: null,
  motivoRequiereAlta: null,
  motivo: 'Observación',
  diagnosticoIngreso: null,
  atencionOrigenId: null,
  altaEn: null,
  motivoAlta: null,
  indicacionesAlta: null,
  version: 1,
  tramos: [TRAMO_TABLERO],
};
