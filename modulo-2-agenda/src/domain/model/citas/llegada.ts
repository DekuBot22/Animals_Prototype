// Feature M2-008
import { CitaNoEsDeHoyError } from '../../errors/cita-no-es-de-hoy.error';
import { TransicionNoPermitidaError } from '../../errors/transicion-no-permitida.error';
import { fechaLocal } from '../shared/fechas';
import { calcularEnZona } from './calcular-en-zona';
import { rangoDelDia } from './calculadora-disponibilidad';

const TOLERANCIA_MS = 15 * 60_000;

export function validarDiaDeLlegada(inicio: Date, ahora: Date, zona: string): void {
  const hoy = calcularEnZona('fecha', () => rangoDelDia(fechaLocal(ahora, zona), zona));
  if (inicio < hoy.inicio || inicio >= hoy.fin) throw new CitaNoEsDeHoyError();
}

export function validarToleranciaInasistencia(inicio: Date, ahora: Date): void {
  if (ahora.getTime() < inicio.getTime() + TOLERANCIA_MS) {
    throw new TransicionNoPermitidaError();
  }
}
