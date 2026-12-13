// Feature M2-018
import { ActualizarContactoDelTutorService } from '../../../src/application/services/recordatorios/actualizar-contacto-del-tutor.service';
import { ContactoCopiado } from '../../../src/domain/model/recordatorios/contacto-copiado';
import type { ActualizacionContactoTutor } from '../../../src/domain/ports/in/recordatorios/actualizar-contacto-del-tutor.use-case';
import type { ContactoCopiadoRepositoryPort } from '../../../src/domain/ports/out/recordatorios/contacto-copiado.repository.port';
import type { ContextoTransaccion } from '../../../src/domain/ports/out/transaccion.port';
import { PrismaMascotaInactivadaRepository } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-mascota-inactivada.repository';
import { PrismaContactoCopiadoRepository } from '../../../src/infrastructure/adapters/out/persistence/recordatorios/prisma-contacto-copiado.repository';
import { ejemploTutorActualizado as ejemplo } from '../../support/tutor-actualizado';

const ahora = new Date('2026-12-12T02:00:00Z');
const tutor = ejemplo.datos.tutor;

describe('ContactoCopiado', () => {
  it('normaliza los canales de contacto sin alterar el nombre copiado', () => {
    expect(ContactoCopiado.de({ ...tutor, email: '   ', telefono: ' 3001234567 ' })).toEqual({
      tutorId: tutor.tutorId,
      tutorNombre: tutor.nombre,
      tutorEmail: null,
      tutorTelefono: '3001234567',
      aceptaRecordatorios: false,
    });
  });

  it.each([
    { tutorId: 'incorrecto' },
    { nombre: ' ' },
    { aceptaRecordatorios: 'false' },
    { email: 1 },
    { telefono: false },
  ])('rechaza el contacto con %p', (campos) => {
    expect(() => ContactoCopiado.de({ ...tutor, ...campos })).toThrow(
      expect.objectContaining({ codigo: 'SOBRE_EVENTO_INVALIDO' }),
    );
  });

  it('Retiro de autorización: suspende un aviso programado', () => {
    expect(
      ContactoCopiado.de(tutor).estadoDeAviso(
        { estado: 'PROGRAMADO', fechaEnvio: '2026-12-11', zonaHoraria: 'America/Bogota' },
        ahora,
      ),
    ).toBe('SIN_AUTORIZACION');
  });

  it.each([
    ['America/Bogota', '2026-12-11', 'PROGRAMADO'],
    ['Europe/Madrid', '2026-12-11', 'SIN_AUTORIZACION'],
    ['Europe/Madrid', '2026-12-13', 'PROGRAMADO'],
  ])('Nueva autorización en %s para el %s', (zonaHoraria, fechaEnvio, estado) => {
    expect(
      ContactoCopiado.de({ ...tutor, aceptaRecordatorios: true }).estadoDeAviso(
        { estado: 'SIN_AUTORIZACION', fechaEnvio, zonaHoraria },
        ahora,
      ),
    ).toBe(estado);
  });
});

describe('ActualizarContactoDelTutorService', () => {
  const datos: ActualizacionContactoTutor = {
    motivo: 'DATOS_DE_CONTACTO',
    clinicaId: ejemplo.clinicaId,
    actualizadoEn: new Date(ejemplo.datos.actualizadoEn),
    contacto: ContactoCopiado.de(tutor),
  };
  const tx: ContextoTransaccion = { __tipo: 'ContextoTransaccion' };

  function preparar() {
    const copias: jest.Mocked<ContactoCopiadoRepositoryPort> = {
      bloquearCitas: jest.fn().mockResolvedValue([]),
      bloquearAvisos: jest.fn().mockResolvedValue([]),
      actualizarCitas: jest.fn().mockResolvedValue(undefined),
      actualizarAvisos: jest.fn().mockResolvedValue(undefined),
    };
    const reloj = jest.fn(() => ahora);
    return { copias, reloj, servicio: new ActualizarContactoDelTutorService(copias, reloj) };
  }

  it('bloquea citas y avisos en ese orden antes de actualizar con la misma transacción', async () => {
    const { copias, reloj, servicio } = preparar();
    copias.bloquearCitas.mockResolvedValue(['cita']);
    copias.bloquearAvisos.mockResolvedValue([
      {
        id: 'aviso',
        estado: 'PROGRAMADO',
        fechaEnvio: '2026-12-11',
        zonaHoraria: 'America/Bogota',
      },
    ]);
    await servicio.actualizar(datos, tx);
    expect(reloj).toHaveBeenCalledTimes(1);
    expect(copias.bloquearCitas).toHaveBeenCalledWith(datos, ahora, tx);
    expect(copias.bloquearAvisos).toHaveBeenCalledWith(datos, tx);
    expect(copias.actualizarCitas).toHaveBeenCalledWith(datos, ['cita'], tx);
    expect(copias.actualizarAvisos).toHaveBeenCalledWith(
      datos,
      ['aviso'],
      'SIN_AUTORIZACION',
      ahora,
      tx,
    );
    const orden = [
      copias.bloquearCitas,
      copias.bloquearAvisos,
      copias.actualizarCitas,
      copias.actualizarAvisos,
    ].map((operacion) => operacion.mock.invocationCallOrder[0]);
    expect(orden).toEqual([...orden].sort((a, b) => a - b));
  });

  it('un tutor sin copias completa el efecto sin escrituras', async () => {
    const { copias, servicio } = preparar();
    await expect(servicio.actualizar(datos, tx)).resolves.toBeUndefined();
    expect(copias.actualizarCitas).not.toHaveBeenCalled();
    expect(copias.actualizarAvisos).not.toHaveBeenCalled();
  });

  it.each([
    [
      'cita',
      (acceso: PrismaContactoCopiadoRepository, tx: ContextoTransaccion) =>
        acceso.bloquearCitas(datos, ahora, tx),
    ],
    [
      'aviso_vacuna',
      (acceso: PrismaContactoCopiadoRepository, tx: ContextoTransaccion) =>
        acceso.bloquearAvisos(datos, tx),
    ],
  ] as const)('el SELECT de %s en M2-018 toma los bloqueos por id', async (tabla, bloquear) => {
    const $queryRaw = jest
      .fn<Promise<[]>, [TemplateStringsArray, ...unknown[]]>()
      .mockResolvedValue([]);
    const txSql = { $queryRaw } as unknown as ContextoTransaccion;
    await bloquear(new PrismaContactoCopiadoRepository(), txSql);
    expect($queryRaw).toHaveBeenCalledTimes(1);
    const [[select]] = $queryRaw.mock.calls;
    expect(select.join('?')).toMatch(new RegExp(`FROM ${tabla}\\b`));
    expect(select.join('?')).toMatch(/ORDER BY id\s+FOR UPDATE/);
  });

  it('el SELECT de avisos al cancelar en M2-011 toma los bloqueos por id', async () => {
    const $queryRaw = jest
      .fn<Promise<[]>, [TemplateStringsArray, ...unknown[]]>()
      .mockResolvedValue([]);
    const txSql = { $queryRaw } as unknown as ContextoTransaccion;
    await new PrismaMascotaInactivadaRepository().cancelarAvisos(
      { clinicaId: datos.clinicaId, mascotaId: '023f3fcc-3b72-421c-8a3e-a5c6c918ced0' },
      ahora,
      txSql,
    );
    expect($queryRaw).toHaveBeenCalledTimes(1);
    const [[select]] = $queryRaw.mock.calls;
    expect(select.join('?')).toContain('FROM aviso_vacuna');
    expect(select.join('?')).toMatch(/ORDER BY id\s+FOR UPDATE/);
  });
});
