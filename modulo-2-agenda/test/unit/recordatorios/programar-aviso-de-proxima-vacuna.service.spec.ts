// Feature M2-016
// Feature M2-011
import { ProgramarAvisoDeProximaVacunaService } from '../../../src/application/services/recordatorios/programar-aviso-de-proxima-vacuna.service';
import {
  calcularFechaEnvio,
  crearAvisoVacuna,
} from '../../../src/domain/model/recordatorios/aviso-vacuna';
import type { VacunaAplicada } from '../../../src/domain/ports/in/recordatorios/programar-aviso-de-proxima-vacuna.use-case';
import type { AvisoVacunaRepositoryPort } from '../../../src/domain/ports/out/recordatorios/aviso-vacuna.repository.port';
import type { ContextoTransaccion } from '../../../src/domain/ports/out/transaccion.port';

const aplicacion = {
  clinicaId: 'clinica',
  sedeId: 'sede',
  aplicacionId: 'aplicacion',
  aplicadaEn: new Date('2026-12-02T15:10:00Z'),
  mascotaId: 'mascota',
  mascotaNombre: 'Luna',
  tutorId: 'tutor',
  tutorNombre: 'Ana',
  tutorEmail: 'ana@example.com',
  tutorTelefono: '3001234567',
  aceptaRecordatorios: true,
  contactoActualizadoEn: new Date('2026-12-02T15:15:00Z'),
  vacunaNombre: 'Vacuna antirrábica',
  dosisCodigo: 'RABIA',
  dosisNombre: 'Rabia',
  proximaDosisFecha: '2027-12-02',
  zonaHoraria: 'America/Bogota',
} satisfies VacunaAplicada;
const ahora = new Date('2026-12-03T02:00:00Z');
const tx = {} as ContextoTransaccion;

function preparar() {
  const avisos = {
    existeAplicacion: jest.fn().mockResolvedValue(false),
    existeAplicacionPosterior: jest.fn().mockResolvedValue(false),
    reemplazarPendientes: jest.fn().mockResolvedValue(undefined),
    insertar: jest.fn().mockResolvedValue(undefined),
  } satisfies AvisoVacunaRepositoryPort;
  const reloj = jest.fn(() => ahora);
  const bloqueos = { bloquearMascota: jest.fn().mockResolvedValue(undefined) };
  const inactivaciones = { existe: jest.fn().mockResolvedValue(false) };
  return {
    avisos,
    reloj,
    bloqueos,
    inactivaciones,
    servicio: new ProgramarAvisoDeProximaVacunaService(avisos, reloj, bloqueos, inactivaciones),
  };
}

describe('AvisoVacuna (M2-016)', () => {
  it('Programar: calcula siete días antes de la dosis del 2 de diciembre de 2027', () => {
    expect(calcularFechaEnvio('2027-12-02', ahora, 'America/Bogota')).toBe('2027-11-25');
  });

  it.each([
    ['Próxima dosis muy cercana (en tres días)', '2026-12-05'],
    ['Próxima dosis ya pasada', '2026-11-29'],
  ])('%s: ajusta la fecha de envío a hoy', (_escenario, fecha) => {
    expect(calcularFechaEnvio(fecha, ahora, 'America/Bogota')).toBe('2026-12-02');
  });

  it('Borde de medianoche: usa la fecha local de la zona del sobre', () => {
    expect(calcularFechaEnvio('2026-12-09', ahora, 'America/Bogota')).toBe('2026-12-02');
    expect(calcularFechaEnvio('2026-12-09', ahora, 'Asia/Tokyo')).toBe('2026-12-03');
  });

  it.each([
    [true, 'PROGRAMADO'],
    [false, 'SIN_AUTORIZACION'],
  ])('con autorización %s y sin contacto guarda %s', (aceptaRecordatorios, estado) => {
    const datos = { ...aplicacion, aceptaRecordatorios, tutorEmail: null, tutorTelefono: null };
    expect(crearAvisoVacuna(datos, ahora)).toEqual({
      ...datos,
      fechaEnvio: '2027-11-25',
      estado,
    });
  });
});

describe('ProgramarAvisoDeProximaVacunaService (M2-016)', () => {
  it('Programar: conserva los datos y usa el reloj y la transacción recibida', async () => {
    const { avisos, reloj, servicio } = preparar();
    await servicio.programar(aplicacion, tx);
    expect(reloj).toHaveBeenCalledTimes(1);
    expect(avisos.existeAplicacion).toHaveBeenCalledWith(aplicacion, tx);
    expect(avisos.existeAplicacionPosterior).toHaveBeenCalledWith(aplicacion, tx);
    expect(avisos.reemplazarPendientes).toHaveBeenCalledWith(aplicacion, tx);
    expect(avisos.insertar).toHaveBeenCalledWith(
      { ...aplicacion, fechaEnvio: '2027-11-25', estado: 'PROGRAMADO' },
      tx,
    );
    expect(avisos.reemplazarPendientes.mock.invocationCallOrder[0]).toBeLessThan(
      avisos.insertar.mock.invocationCallOrder[0],
    );
  });

  it('Bloquea a la mascota antes de leer las aplicaciones y la constancia', async () => {
    const { avisos, bloqueos, inactivaciones, servicio } = preparar();
    await servicio.programar(aplicacion, tx);
    expect(bloqueos.bloquearMascota).toHaveBeenCalledWith(aplicacion, tx);
    expect(inactivaciones.existe).toHaveBeenCalledWith(aplicacion, tx);
    const [bloqueo] = bloqueos.bloquearMascota.mock.invocationCallOrder;
    for (const consulta of [
      avisos.existeAplicacion,
      avisos.existeAplicacionPosterior,
      inactivaciones.existe,
    ]) {
      expect(bloqueo).toBeLessThan(consulta.mock.invocationCallOrder[0]);
    }
  });

  it('Con constancia de fallecimiento reemplaza los pendientes y omite el aviso nuevo', async () => {
    const { avisos, inactivaciones, servicio } = preparar();
    inactivaciones.existe.mockResolvedValue(true);
    await servicio.programar(aplicacion, tx);
    expect(avisos.reemplazarPendientes).toHaveBeenCalledWith(aplicacion, tx);
    expect(avisos.insertar).not.toHaveBeenCalled();
  });

  it('Sin próxima dosis: no crea aviso', async () => {
    const { avisos, servicio } = preparar();
    await servicio.programar({ ...aplicacion, proximaDosisFecha: null }, tx);
    expect(avisos.insertar).not.toHaveBeenCalled();
  });

  it('Sin autorización: guarda el aviso como SIN_AUTORIZACION', async () => {
    const { avisos, servicio } = preparar();
    await servicio.programar({ ...aplicacion, aceptaRecordatorios: false }, tx);
    expect(avisos.insertar).toHaveBeenCalledWith(
      expect.objectContaining({ estado: 'SIN_AUTORIZACION' }),
      tx,
    );
  });

  it('Reemplazo sin nueva dosis: reemplaza el aviso pendiente y no crea otro', async () => {
    const { avisos, servicio } = preparar();
    const sinDosis = { ...aplicacion, proximaDosisFecha: null };
    await servicio.programar(sinDosis, tx);
    expect(avisos.reemplazarPendientes).toHaveBeenCalledWith(sinDosis, tx);
    expect(avisos.insertar).not.toHaveBeenCalled();
  });

  it('Llegada fuera de orden: una aplicación posterior conserva todos los avisos', async () => {
    const { avisos, servicio } = preparar();
    avisos.existeAplicacionPosterior.mockResolvedValue(true);
    await servicio.programar(aplicacion, tx);
    expect(avisos.reemplazarPendientes).not.toHaveBeenCalled();
    expect(avisos.insertar).not.toHaveBeenCalled();
  });

  it('Reenvío con otro eventoId: la misma aplicacionId deja el aviso intacto', async () => {
    const { avisos, servicio } = preparar();
    avisos.existeAplicacion.mockResolvedValue(true);
    await servicio.programar(aplicacion, tx);
    expect(avisos.existeAplicacionPosterior).not.toHaveBeenCalled();
    expect(avisos.reemplazarPendientes).not.toHaveBeenCalled();
    expect(avisos.insertar).not.toHaveBeenCalled();
  });
});
