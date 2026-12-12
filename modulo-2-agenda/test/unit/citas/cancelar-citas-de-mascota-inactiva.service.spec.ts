// Feature M2-011
import { CancelarCitasDeMascotaInactivaService } from '../../../src/application/services/citas/cancelar-citas-de-mascota-inactiva.service';
import {
  ESTADOS_CITA_CANCELABLE_POR_INACTIVACION,
  registrarCancelacionPorInactivacion,
} from '../../../src/domain/model/citas/cancelacion-inactivacion';
import type { ContextoTransaccion } from '../../../src/domain/ports/out/transaccion.port';
import { ejemploMascotaInactivada as ejemplo } from '../../support/mascota-inactivada';

const ahora = new Date('2026-12-05T15:00:00Z');
const mascota = { clinicaId: ejemplo.clinicaId, mascotaId: ejemplo.datos.mascotaId };
const inactivacion = {
  ...mascota,
  eventoId: ejemplo.eventoId,
  motivo: ejemplo.datos.motivo,
  fecha: ejemplo.datos.fecha,
  registradaEn: new Date(ejemplo.datos.registradaEn),
};

function preparar() {
  const tx = {} as ContextoTransaccion;
  const inactivaciones = {
    bloquearCitas: jest.fn().mockResolvedValue([]),
    registrar: jest.fn(),
    existe: jest.fn(),
    cancelarAvisos: jest.fn(),
    marcarHospitalizacion: jest.fn(),
  };
  const citas = { actualizar: jest.fn(), registrar: jest.fn() };
  const bloqueos = { bloquearMascota: jest.fn() };
  const servicio = new CancelarCitasDeMascotaInactivaService(
    inactivaciones,
    citas,
    bloqueos,
    () => ahora,
  );
  return { tx, inactivaciones, citas, bloqueos, servicio };
}

it('Dominio de la cancelación: solo PROGRAMADA y EN_SALA y una entrada de historial del sistema', () => {
  expect(ESTADOS_CITA_CANCELABLE_POR_INACTIVACION).toEqual(['PROGRAMADA', 'EN_SALA']);
  expect(registrarCancelacionPorInactivacion(mascota.clinicaId, 'cita', ahora)).toEqual({
    clinicaId: mascota.clinicaId,
    citaId: 'cita',
    tipo: 'CANCELACION',
    motivo: 'MASCOTA_INACTIVADA',
    observacion: null,
    registradoPor: null,
    registradoPorNombre: null,
    registradoEn: ahora,
    inicioAnterior: null,
    inicioNuevo: null,
    veterinarioAnteriorId: null,
    veterinarioNuevoId: null,
  });
});

it('Bloquea primero las citas y luego la mascota y aplica los efectos en la transacción', async () => {
  const { servicio, tx, inactivaciones, citas, bloqueos } = preparar();
  inactivaciones.bloquearCitas.mockResolvedValue([
    { id: 'cita', version: 3, actualizadoPor: 'usuario' },
  ]);
  await servicio.cancelar(inactivacion, tx);
  expect(inactivaciones.bloquearCitas).toHaveBeenCalledWith(mascota, tx);
  expect(bloqueos.bloquearMascota).toHaveBeenCalledWith(mascota, tx);
  expect(inactivaciones.bloquearCitas.mock.invocationCallOrder[0]).toBeLessThan(
    bloqueos.bloquearMascota.mock.invocationCallOrder[0],
  );
  expect(bloqueos.bloquearMascota.mock.invocationCallOrder[0]).toBeLessThan(
    inactivaciones.registrar.mock.invocationCallOrder[0],
  );
  expect(inactivaciones.registrar).toHaveBeenCalledWith(inactivacion, ahora, tx);
  expect(citas.actualizar).toHaveBeenCalledWith(
    mascota.clinicaId,
    'cita',
    3,
    {
      estado: 'CANCELADA',
      motivo: 'MASCOTA_INACTIVADA',
      usuarioId: 'usuario',
      ahora,
    },
    tx,
  );
  expect(citas.registrar).toHaveBeenCalledWith(
    registrarCancelacionPorInactivacion(mascota.clinicaId, 'cita', ahora),
    tx,
  );
  expect(inactivaciones.cancelarAvisos).toHaveBeenCalledWith(mascota, ahora, tx);
  expect(inactivaciones.marcarHospitalizacion).toHaveBeenCalledWith(inactivacion, ahora, tx);
});

it('Registra la constancia aunque no haya citas y propaga los errores al inbox', async () => {
  const { servicio, tx, inactivaciones, citas } = preparar();
  const fallo = new Error('Error de persistencia');
  inactivaciones.cancelarAvisos.mockRejectedValue(fallo);
  await expect(servicio.cancelar(inactivacion, tx)).rejects.toBe(fallo);
  expect(inactivaciones.registrar).toHaveBeenCalledWith(inactivacion, ahora, tx);
  expect(citas.actualizar).not.toHaveBeenCalled();
  expect(inactivaciones.marcarHospitalizacion).not.toHaveBeenCalled();
});
