// Feature M1-003
// Feature M1-004
// Caso de uso «Gestionar tutores» con puertos simulados (sin Nest, sin Prisma, sin RabbitMQ).
import { BusquedaMuyCortaError } from '../../../src/domain/errors/busqueda-muy-corta.error';
import { DocumentoDuplicadoError } from '../../../src/domain/errors/documento-duplicado.error';
import { DocumentoInvalidoError } from '../../../src/domain/errors/documento-invalido.error';
import {
  DatosInvalidosError,
  ProhibidoError,
  VersionEnConflictoError,
} from '../../../src/domain/errors/error-dominio';
import { TutorNoEncontradoError } from '../../../src/domain/errors/tutor-no-encontrado.error';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import type { TutorActualizadoDatos } from '../../../src/domain/model/registro/tutor-actualizado';
import type { TutorEventosPort } from '../../../src/domain/ports/out/registro/tutor-eventos.port';
import { GestionarTutoresService } from '../../../src/application/services/registro/gestionar-tutores.service';
import { TransaccionMemoria } from '../../support/dobles';
import { unaMascota } from '../../support/mascota-ejemplo';
import { AlmacenMascotas, MascotasMemoria } from '../../support/mascotas-memoria';
import { AlmacenTutores, TutoresMemoria } from '../../support/tutores-memoria';

const actor = (cambios: Partial<UsuarioAutenticado> = {}): UsuarioAutenticado => ({
  usuarioId: 'u-1',
  clinicaId: 'c-1',
  nombre: 'Ana',
  roles: ['RECEPCIONISTA'],
  sedes: [],
  zonaHoraria: 'America/Bogota',
  ...cambios,
});

class EventosFalsos implements TutorEventosPort {
  publicados: Array<{ datos: TutorActualizadoDatos; ocurridoEn: Date }> = [];
  falla: Error | null = null;
  async tutorActualizado(datos: TutorActualizadoDatos, ocurridoEn: Date): Promise<void> {
    if (this.falla) throw this.falla;
    this.publicados.push({ datos, ocurridoEn });
  }
  guardar(): () => void {
    const copia = [...this.publicados];
    return () => {
      this.publicados = copia;
    };
  }
}

function crearServicio() {
  const almacen = new AlmacenTutores();
  const mascotas = new AlmacenMascotas();
  const eventos = new EventosFalsos();
  const transaccion = new TransaccionMemoria();
  transaccion.registrar(almacen);
  transaccion.registrar(eventos);
  let n = 0;
  const servicio = new GestionarTutoresService(
    transaccion,
    new TutoresMemoria(almacen),
    eventos,
    { nuevoId: () => `t-${++n}` },
    new MascotasMemoria(mascotas),
  );
  return { servicio, almacen, eventos, mascotas };
}
const comando = (cambios: Record<string, unknown> = {}) => ({
  tipoDocumento: 'CC',
  numeroDocumento: '1082345678',
  nombres: 'Ana',
  apellidos: 'Pérez',
  email: 'ana@example.com',
  telefono: '3001234567',
  ...cambios,
});

describe('GestionarTutoresService.registrar', () => {
  it('guarda el tutor de la clínica del actor sin autorización y sin publicar evento', async () => {
    const { servicio, almacen, eventos } = crearServicio();
    const res = await servicio.registrar(actor(), comando());
    expect(res).toEqual({ tutorId: 't-1', version: 1 });
    expect(almacen.tutores.get('t-1')).toMatchObject({
      clinicaId: 'c-1',
      aceptaRecordatorios: false,
    });
    expect(almacen.auditoria.get('t-1')).toEqual({ creadoPor: 'u-1', actualizadoPor: 'u-1' });
    expect(eventos.publicados).toHaveLength(0);
  });

  it('un actor sin clínica (superadministrador) recibe PROHIBIDO', async () => {
    const { servicio } = crearServicio();
    await expect(servicio.registrar(actor({ clinicaId: null }), comando())).rejects.toThrow(
      ProhibidoError,
    );
  });

  it('documento repetido en la clínica es DOCUMENTO_DUPLICADO; en otra clínica es válido', async () => {
    const { servicio } = crearServicio();
    await servicio.registrar(actor(), comando());
    await expect(servicio.registrar(actor(), comando({ nombres: 'Otra' }))).rejects.toThrow(
      DocumentoDuplicadoError,
    );
    await expect(servicio.registrar(actor({ clinicaId: 'c-2' }), comando())).resolves.toMatchObject(
      { version: 1 },
    );
  });

  it('un documento mal formado es DOCUMENTO_INVALIDO y no guarda nada', async () => {
    const { servicio, almacen } = crearServicio();
    await expect(servicio.registrar(actor(), comando({ numeroDocumento: '12AB' }))).rejects.toThrow(
      DocumentoInvalidoError,
    );
    expect(almacen.tutores.size).toBe(0);
  });
});

describe('GestionarTutoresService.buscar', () => {
  it('exige al menos 2 caracteres recortados', async () => {
    const { servicio } = crearServicio();
    for (const q of [undefined, '', ' ', 'a', ' a ', 5]) {
      await expect(servicio.buscar(actor(), { q })).rejects.toThrow(BusquedaMuyCortaError);
    }
    await expect(servicio.buscar(actor(), { q: 'ab' })).resolves.toMatchObject({
      total: 0,
      items: [],
    });
  });

  it('devuelve solo los de la clínica, con mascotasActivas en 0 y la fecha en la zona del actor', async () => {
    const { servicio } = crearServicio();
    await servicio.registrar(actor(), comando());
    await servicio.registrar(actor({ clinicaId: 'c-2' }), comando());
    const res = await servicio.buscar(actor(), { q: ' Ana ' });
    expect(res.total).toBe(1);
    expect(res.items[0]).toMatchObject({ tutorId: 't-1', mascotasActivas: 0, nombre: 'Ana Pérez' });
    expect(res.items[0].actualizadoEn).toMatch(/-05:00$/);
  });

  it('T017: mascotasActivas es el dato real de mascotas: cuenta solo las activas del tutor, de su clínica', async () => {
    const { servicio, mascotas } = crearServicio();
    await servicio.registrar(actor(), comando());
    await servicio.registrar(actor(), comando({ numeroDocumento: '1082345679', nombres: 'Luis' }));
    const activa = (id: string, tutorId: string, extra: Record<string, unknown> = {}) =>
      mascotas.mascotas.set(
        id,
        unaMascota({ id, tutorId, numeroHistoria: `HC-${id}`, microchip: null, ...extra }),
      );
    activa('m-1', 't-1');
    activa('m-2', 't-1');
    activa('m-3', 't-1', { estado: 'FALLECIDA' });
    activa('m-4', 't-1', { clinicaId: 'c-2' });
    const res = await servicio.buscar(actor(), { q: 'ana' });
    expect(res.items[0]).toMatchObject({ tutorId: 't-1', mascotasActivas: 2 });
    const otro = await servicio.buscar(actor(), { q: 'luis' });
    expect(otro.items[0]).toMatchObject({ tutorId: 't-2', mascotasActivas: 0 });
  });

  it('una paginación inválida es DATOS_INVALIDOS', async () => {
    const { servicio } = crearServicio();
    await expect(servicio.buscar(actor(), { q: 'ana', pagina: '0' })).rejects.toThrow(
      DatosInvalidosError,
    );
  });
});

describe('GestionarTutoresService.editar', () => {
  async function conTutor(aceptaRecordatorios = true) {
    const ctx = crearServicio();
    await ctx.servicio.registrar(actor(), comando({ aceptaRecordatorios }));
    return ctx;
  }
  const edicion = (cambios: Record<string, unknown> = {}) => ({
    ...comando({ aceptaRecordatorios: true }),
    version: 1,
    ...cambios,
  });

  it('un cambio de autorización publica un evento con el instante del cambio y la zona del actor', async () => {
    const { servicio, eventos, almacen } = await conTutor();
    const vista = await servicio.editar(actor(), 't-1', edicion({ aceptaRecordatorios: false }));
    expect(vista).toMatchObject({ aceptaRecordatorios: false, version: 2 });
    expect(eventos.publicados).toHaveLength(1);
    const { datos, ocurridoEn } = eventos.publicados[0];
    expect(datos.tutor.aceptaRecordatorios).toBe(false);
    expect(datos.motivo).toBe('DATOS_DE_CONTACTO');
    expect(datos.actualizadoEn).toMatch(/-05:00$/);
    // El contrato usa segundos (`2026-12-03T10:00:00-05:00`).
    expect(new Date(datos.actualizadoEn).getTime()).toBe(
      Math.floor(ocurridoEn.getTime() / 1000) * 1000,
    );
    expect(almacen.auditoria.get('t-1')?.actualizadoPor).toBe('u-1');
  });

  it('un cambio solo de dirección guarda pero no publica', async () => {
    const { servicio, eventos } = await conTutor();
    await servicio.editar(actor(), 't-1', edicion({ direccion: 'Calle 1' }));
    expect(eventos.publicados).toHaveLength(0);
  });

  it('si el evento no se puede escribir, el cambio se revierte (misma transacción)', async () => {
    const { servicio, eventos, almacen } = await conTutor();
    eventos.falla = new Error('outbox caído');
    await expect(
      servicio.editar(actor(), 't-1', edicion({ email: 'otro@example.com' })),
    ).rejects.toThrow('outbox caído');
    expect(almacen.tutores.get('t-1')).toMatchObject({ email: 'ana@example.com', version: 1 });
  });

  it('versión vieja o carrera al guardar es VERSION_EN_CONFLICTO y no publica', async () => {
    const { servicio, eventos, almacen } = await conTutor();
    await expect(
      servicio.editar(actor(), 't-1', edicion({ version: 7, telefono: '3100000000' })),
    ).rejects.toThrow(VersionEnConflictoError);
    almacen.conflictosPendientes = 1;
    await expect(
      servicio.editar(actor(), 't-1', edicion({ telefono: '3100000000' })),
    ).rejects.toThrow(VersionEnConflictoError);
    expect(eventos.publicados).toHaveLength(0);
  });

  it('un tutor de otra clínica o inexistente es TUTOR_NO_ENCONTRADO', async () => {
    const { servicio } = await conTutor();
    await expect(servicio.editar(actor({ clinicaId: 'c-2' }), 't-1', edicion())).rejects.toThrow(
      TutorNoEncontradoError,
    );
    await expect(servicio.editar(actor(), 'nope', edicion())).rejects.toThrow(
      TutorNoEncontradoError,
    );
  });

  it('corregir el documento a uno ajeno es DOCUMENTO_DUPLICADO y no publica', async () => {
    const { servicio, eventos } = await conTutor();
    await servicio.registrar(actor(), comando({ numeroDocumento: '1090000001' }));
    await expect(
      servicio.editar(actor(), 't-1', edicion({ numeroDocumento: '1090000001' })),
    ).rejects.toThrow(DocumentoDuplicadoError);
    expect(eventos.publicados).toHaveLength(0);
  });
});
