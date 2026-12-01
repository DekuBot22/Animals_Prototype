// Feature M1-004
// Caso de uso «Gestionar mascotas» con puertos simulados (sin Nest, sin Prisma, sin RabbitMQ). El
// contador del número de historia, la mascota, el historial y el evento van en la misma
// transacción en memoria, que revierte todo si algo falla.
import { GestionarMascotasService } from '../../../src/application/services/registro/gestionar-mascotas.service';
import {
  DatosInvalidosError,
  ProhibidoError,
  VersionEnConflictoError,
} from '../../../src/domain/errors/error-dominio';
import { EspecieNoEncontradaError } from '../../../src/domain/errors/especie-no-encontrada.error';
import { MascotaFallecidaError } from '../../../src/domain/errors/mascota-fallecida.error';
import { MascotaNoEncontradaError } from '../../../src/domain/errors/mascota-no-encontrada.error';
import { MicrochipDuplicadoError } from '../../../src/domain/errors/microchip-duplicado.error';
import { RazaNoCorrespondeError } from '../../../src/domain/errors/raza-no-corresponde.error';
import { RazaNoEncontradaError } from '../../../src/domain/errors/raza-no-encontrada.error';
import { TutorNoEncontradoError } from '../../../src/domain/errors/tutor-no-encontrado.error';
import { Especie } from '../../../src/domain/model/catalogos/especie';
import { Raza } from '../../../src/domain/model/catalogos/raza';
import { Tutor } from '../../../src/domain/model/registro/tutor';
import type { TutorActualizadoDatos } from '../../../src/domain/model/registro/tutor-actualizado';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import type { TutorEventosPort } from '../../../src/domain/ports/out/registro/tutor-eventos.port';
import { AlmacenCatalogos, EspeciesMemoria, RazasMemoria } from '../../support/catalogos-memoria';
import { TransaccionMemoria } from '../../support/dobles';
import { unaMascota } from '../../support/mascota-ejemplo';
import {
  AlmacenMascotas,
  ConsecutivoMemoria,
  HistorialTutorMemoria,
  MascotasMemoria,
} from '../../support/mascotas-memoria';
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

const tutor = (id: string, clinicaId = 'c-1', numero = '1082345678') =>
  Tutor.crear(
    {
      id,
      clinicaId,
      tipoDocumento: 'CC',
      numeroDocumento: numero,
      nombres: 'Ana',
      apellidos: 'Pérez',
    },
    new Date('2026-12-01T15:00:00Z'),
  );

function crear() {
  const tutores = new AlmacenTutores();
  const catalogos = new AlmacenCatalogos();
  const mascotas = new AlmacenMascotas();
  const eventos = new EventosFalsos();
  const consecutivo = new ConsecutivoMemoria(mascotas);
  const transaccion = new TransaccionMemoria();
  [tutores, catalogos, mascotas, eventos].forEach((a) => transaccion.registrar(a));

  tutores.tutores.set('t-1', tutor('t-1'));
  tutores.tutores.set('t-2', tutor('t-2', 'c-1', '52345678'));
  tutores.tutores.set('t-otra', tutor('t-otra', 'c-2', '99999999'));
  const especie = (id: string, codigo: string, clinicaId = 'c-1', activa = true) =>
    catalogos.especies.set(
      id,
      new Especie({ id, clinicaId, codigo, nombre: codigo, activa, version: 1 }),
    );
  especie('e-canino', 'CANINO');
  especie('e-felino', 'FELINO');
  especie('e-inactiva', 'REPTIL', 'c-1', false);
  especie('e-otra', 'CANINO', 'c-2');
  const raza = (id: string, especieId: string, nombre: string, activa = true, clinicaId = 'c-1') =>
    catalogos.razas.set(id, new Raza({ id, clinicaId, especieId, nombre, activa, version: 1 }));
  raza('r-labrador', 'e-canino', 'Labrador');
  raza('r-persa', 'e-felino', 'Persa');
  raza('r-vieja', 'e-canino', 'Raza vieja', false);

  let n = 0;
  const servicio = new GestionarMascotasService(
    transaccion,
    new MascotasMemoria(mascotas),
    new HistorialTutorMemoria(mascotas),
    new TutoresMemoria(tutores),
    new EspeciesMemoria(catalogos),
    new RazasMemoria(catalogos),
    consecutivo,
    eventos,
    { nuevoId: () => `id-${++n}` },
  );
  return { servicio, tutores, catalogos, mascotas, eventos, consecutivo };
}

const comando = (cambios: Record<string, unknown> = {}) => ({
  tutorId: 't-1',
  nombre: 'Luna',
  especieId: 'e-canino',
  sexo: 'HEMBRA',
  esterilizado: false,
  tamano: 'MEDIANO',
  pesoKg: '12',
  ...cambios,
});
const edicion = (version: number, cambios: Record<string, unknown> = {}) => {
  const { tutorId: _t, ...resto } = comando();
  return { ...resto, version, ...cambios };
};

describe('GestionarMascotasService.registrar', () => {
  it('Registro: queda ACTIVA con el siguiente número de historia (HC-000001, HC-000002, …) y la auditoría', async () => {
    const { servicio, mascotas } = crear();
    const primera = await servicio.registrar(actor(), comando());
    const segunda = await servicio.registrar(actor(), comando({ nombre: 'Nube' }));
    expect(primera).toEqual({ mascotaId: 'id-1', numeroHistoria: 'HC-000001', version: 1 });
    expect(segunda.numeroHistoria).toBe('HC-000002');
    expect(mascotas.mascotas.get('id-1')).toMatchObject({
      clinicaId: 'c-1',
      tutorId: 't-1',
      estado: 'ACTIVA',
      pesoKg: '12.00',
    });
    expect(mascotas.auditoria.get('id-1')).toEqual({ creadoPor: 'u-1', actualizadoPor: 'u-1' });
  });

  it('FR-002: el contador es por clínica (la otra clínica empieza en HC-000001)', async () => {
    const { servicio, tutores } = crear();
    await servicio.registrar(actor(), comando());
    await servicio.registrar(actor(), comando());
    const deOtra = await servicio.registrar(
      actor({ clinicaId: 'c-2' }),
      comando({ tutorId: 't-otra', especieId: 'e-otra' }),
    );
    expect(deOtra.numeroHistoria).toBe('HC-000001');
    expect(tutores.tutores.size).toBe(3);
  });

  it('SC-001: un registro que falla NO gasta el número (sin huecos): microchip repetido y luego otro alta', async () => {
    const { servicio, mascotas } = crear();
    await servicio.registrar(actor(), comando({ microchip: '985112003456789' }));
    await expect(
      servicio.registrar(actor(), comando({ nombre: 'Otra', microchip: '985112003456789' })),
    ).rejects.toThrow(MicrochipDuplicadoError);
    expect(mascotas.contadores.get('c-1|HISTORIA')).toBe(1);
    const siguiente = await servicio.registrar(actor(), comando({ nombre: 'Tercera' }));
    expect(siguiente.numeroHistoria).toBe('HC-000002');
  });

  it('un dato inválido no pide ni gasta el contador (DATOS_INVALIDOS antes de la transacción)', async () => {
    const { servicio, consecutivo } = crear();
    await expect(servicio.registrar(actor(), comando({ pesoKg: '0' }))).rejects.toThrow(
      DatosInvalidosError,
    );
    await expect(servicio.registrar(actor(), comando({ microchip: '1' }))).rejects.toThrow(
      DatosInvalidosError,
    );
    expect(consecutivo.llamadas).toBe(0);
  });

  it('tampoco gasta el contador si el tutor, la especie o la raza no cuadran', async () => {
    const { servicio, consecutivo, mascotas } = crear();
    await expect(servicio.registrar(actor(), comando({ tutorId: 't-x' }))).rejects.toThrow(
      TutorNoEncontradoError,
    );
    await expect(servicio.registrar(actor(), comando({ especieId: 'e-x' }))).rejects.toThrow(
      EspecieNoEncontradaError,
    );
    await expect(servicio.registrar(actor(), comando({ razaId: 'r-persa' }))).rejects.toThrow(
      RazaNoCorrespondeError,
    );
    expect(consecutivo.llamadas).toBe(0);
    expect(mascotas.mascotas.size).toBe(0);
  });

  it('el tutor y la especie de OTRA clínica no existen para quien pregunta', async () => {
    const { servicio } = crear();
    await expect(servicio.registrar(actor(), comando({ tutorId: 't-otra' }))).rejects.toThrow(
      TutorNoEncontradoError,
    );
    await expect(servicio.registrar(actor(), comando({ especieId: 'e-otra' }))).rejects.toThrow(
      EspecieNoEncontradaError,
    );
  });

  it('Raza de otra especie: RAZA_NO_CORRESPONDE (Persa es de Felino, la mascota es Canino)', async () => {
    const { servicio } = crear();
    await expect(servicio.registrar(actor(), comando({ razaId: 'r-persa' }))).rejects.toMatchObject(
      {
        codigo: 'RAZA_NO_CORRESPONDE',
        http: 400,
        message: 'La raza no pertenece a la especie.',
      },
    );
    const ok = await servicio.registrar(actor(), comando({ razaId: 'r-labrador' }));
    expect(ok.numeroHistoria).toBe('HC-000001');
  });

  it('una raza que no existe es RAZA_NO_ENCONTRADA; una raza o especie inactiva es DATOS_INVALIDOS con el campo', async () => {
    const { servicio } = crear();
    await expect(servicio.registrar(actor(), comando({ razaId: 'r-x' }))).rejects.toThrow(
      RazaNoEncontradaError,
    );
    await expect(servicio.registrar(actor(), comando({ razaId: 'r-vieja' }))).rejects.toMatchObject(
      {
        detalles: [{ campo: 'razaId', problema: 'La raza está inactiva' }],
      },
    );
    await expect(
      servicio.registrar(actor(), comando({ especieId: 'e-inactiva' })),
    ).rejects.toMatchObject({
      detalles: [{ campo: 'especieId', problema: 'La especie está inactiva' }],
    });
  });

  it('la clínica sale del token: un actor sin clínica es PROHIBIDO', async () => {
    const { servicio } = crear();
    await expect(servicio.registrar(actor({ clinicaId: null }), comando())).rejects.toThrow(
      ProhibidoError,
    );
  });
});

describe('GestionarMascotasService.editar', () => {
  async function conLuna(cambios: Record<string, unknown> = {}) {
    const entorno = crear();
    await entorno.servicio.registrar(actor(), comando(cambios));
    return entorno;
  }

  it('Alerta visible: se agrega la alergia a penicilina y queda como alerta; sube la versión y se audita', async () => {
    const { servicio, mascotas } = await conLuna();
    const vista = await servicio.editar(
      actor({ usuarioId: 'u-2' }),
      'id-1',
      edicion(1, { alergias: 'Penicilina' }),
    );
    expect(vista).toMatchObject({
      mascotaId: 'id-1',
      version: 2,
      numeroHistoria: 'HC-000001',
      alergias: 'Penicilina',
      alertas: [{ tipo: 'ALERGIA', descripcion: 'Penicilina' }],
    });
    expect(vista.actualizadoEn).toMatch(/-05:00$/);
    expect(mascotas.auditoria.get('id-1')).toEqual({ creadoPor: 'u-1', actualizadoPor: 'u-2' });
  });

  it('Mascota fallecida: se rechaza con MASCOTA_FALLECIDA y no cambia nada', async () => {
    const { servicio, mascotas } = await conLuna();
    mascotas.mascotas.set(
      'id-1',
      unaMascota({ id: 'id-1', estado: 'FALLECIDA', tutorId: 't-1', especieId: 'e-canino' }),
    );
    await expect(
      servicio.editar(actor(), 'id-1', edicion(1, { nombre: 'X' })),
    ).rejects.toMatchObject({
      codigo: 'MASCOTA_FALLECIDA',
      http: 409,
      message: 'La mascota está registrada como fallecida.',
    });
    expect(mascotas.mascotas.get('id-1')!.nombre).toBe('Luna');
  });

  it('MASCOTA_NO_ENCONTRADA para una inexistente o de otra clínica', async () => {
    const { servicio } = await conLuna();
    await expect(servicio.editar(actor(), 'no-existe', edicion(1))).rejects.toThrow(
      MascotaNoEncontradaError,
    );
    await expect(servicio.editar(actor({ clinicaId: 'c-2' }), 'id-1', edicion(1))).rejects.toThrow(
      MascotaNoEncontradaError,
    );
  });

  it('VERSION_EN_CONFLICTO con una versión vieja y cuando otra persona se adelantó en el guardado', async () => {
    const { servicio, mascotas } = await conLuna();
    await servicio.editar(actor(), 'id-1', edicion(1, { color: 'Café' }));
    await expect(servicio.editar(actor(), 'id-1', edicion(1, { color: 'Negro' }))).rejects.toThrow(
      VersionEnConflictoError,
    );
    mascotas.conflictosPendientes = 1;
    await expect(servicio.editar(actor(), 'id-1', edicion(2, { color: 'Negro' }))).rejects.toThrow(
      VersionEnConflictoError,
    );
    expect(mascotas.mascotas.get('id-1')!.color).toBe('Café');
  });

  it('MICROCHIP_DUPLICADO al ponerle a una mascota el microchip de otra; el suyo propio no cuenta', async () => {
    const { servicio } = await conLuna({ microchip: '985112003456789' });
    await servicio.registrar(actor(), comando({ nombre: 'Nube' }));
    await expect(
      servicio.editar(actor(), 'id-2', edicion(1, { microchip: '985112003456789' })),
    ).rejects.toThrow(MicrochipDuplicadoError);
    const igual = await servicio.editar(
      actor(),
      'id-1',
      edicion(1, { microchip: '985112003456789' }),
    );
    expect(igual.version).toBe(2);
  });

  it('cambiar la raza exige que sea de la especie; una raza ya asignada que luego se desactivó se conserva', async () => {
    const { servicio, mascotas } = await conLuna({ razaId: 'r-labrador' });
    await expect(
      servicio.editar(actor(), 'id-1', edicion(1, { razaId: 'r-persa' })),
    ).rejects.toThrow(RazaNoCorrespondeError);
    // M1-001: las mascotas conservan la raza aunque se desactive.
    mascotas.mascotas.set(
      'id-1',
      unaMascota({ id: 'id-1', especieId: 'e-canino', razaId: 'r-vieja', tutorId: 't-1' }),
    );
    const igual = await servicio.editar(
      actor(),
      'id-1',
      edicion(1, { razaId: 'r-vieja', color: 'Café' }),
    );
    expect(igual).toMatchObject({ razaId: 'r-vieja', color: 'Café' });
    await expect(
      servicio.editar(actor(), 'id-1', edicion(2, { razaId: 'r-labrador' })),
    ).resolves.toBeDefined();
  });

  it('cambiar la especie sin cambiar la raza deja la raza de la especie anterior: RAZA_NO_CORRESPONDE', async () => {
    const { servicio } = await conLuna({ razaId: 'r-labrador' });
    await expect(
      servicio.editar(actor(), 'id-1', edicion(1, { especieId: 'e-felino', razaId: 'r-labrador' })),
    ).rejects.toThrow(RazaNoCorrespondeError);
    const ok = await servicio.editar(
      actor(),
      'id-1',
      edicion(1, { especieId: 'e-felino', razaId: 'r-persa' }),
    );
    expect(ok).toMatchObject({ especieId: 'e-felino', razaId: 'r-persa' });
  });

  it('el PUT no cambia el tutor ni el número de historia', async () => {
    const { servicio } = await conLuna();
    const vista = await servicio.editar(actor(), 'id-1', edicion(1, { nombre: 'Luna II' }));
    expect(vista).toMatchObject({ tutorId: 't-1', numeroHistoria: 'HC-000001', nombre: 'Luna II' });
  });
});

describe('GestionarMascotasService.listarDeTutor', () => {
  it('lista las mascotas del tutor con edad y alertas, por nombre; las de otro tutor o clínica no salen', async () => {
    const { servicio } = crear();
    await servicio.registrar(
      actor(),
      comando({
        nombre: 'Zeta',
        fechaNacimiento: '2020-01-01',
        fechaNacimientoEstimada: true,
        alergias: 'Polen',
      }),
    );
    await servicio.registrar(actor(), comando({ nombre: 'Alfa' }));
    await servicio.registrar(actor(), comando({ nombre: 'De otro', tutorId: 't-2' }));
    const { items } = await servicio.listarDeTutor(actor(), 't-1');
    expect(items.map((m) => m.nombre)).toEqual(['Alfa', 'Zeta']);
    expect(items[1].edad).toMatchObject({ aproximada: true });
    expect(items[1].alertas).toEqual([{ tipo: 'ALERGIA', descripcion: 'Polen' }]);
    expect(items[0].edad).toBeNull();
  });

  it('TUTOR_NO_ENCONTRADO si el tutor no existe o es de otra clínica', async () => {
    const { servicio } = crear();
    await expect(servicio.listarDeTutor(actor(), 't-x')).rejects.toThrow(TutorNoEncontradoError);
    await expect(servicio.listarDeTutor(actor(), 't-otra')).rejects.toThrow(TutorNoEncontradoError);
  });
});

describe('GestionarMascotasService.cambiarTutor', () => {
  async function conLuna() {
    const entorno = crear();
    await entorno.servicio.registrar(actor(), comando({ alergias: 'Penicilina' }));
    return entorno;
  }

  it('Transferencia: el tutor queda t-2, el historial guarda el cambio y la historia sigue al animal', async () => {
    const { servicio, mascotas } = await conLuna();
    const vista = await servicio.cambiarTutor(actor({ usuarioId: 'u-3' }), 'id-1', {
      tutorId: 't-2',
      version: 1,
    });
    expect(vista).toMatchObject({
      tutorId: 't-2',
      numeroHistoria: 'HC-000001',
      alergias: 'Penicilina',
      version: 2,
    });
    expect(vista.historialDeTutor).toEqual([
      {
        tutorAnteriorId: 't-1',
        tutorNuevoId: 't-2',
        cambiadoPor: 'u-3',
        cambiadoEn: expect.stringMatching(/-05:00$/),
      },
    ]);
    expect(mascotas.historial).toHaveLength(1);
    expect(mascotas.historial[0]).toMatchObject({ clinicaId: 'c-1', mascotaId: 'id-1' });
  });

  it('FR-006: publica TUTOR_ACTUALIZADO con motivo CAMBIO_DE_TUTOR, la mascota y los datos del tutor NUEVO', async () => {
    const { servicio, eventos } = await conLuna();
    await servicio.cambiarTutor(actor(), 'id-1', { tutorId: 't-2', version: 1 });
    expect(eventos.publicados).toHaveLength(1);
    const { datos, ocurridoEn } = eventos.publicados[0];
    expect(datos).toMatchObject({
      motivo: 'CAMBIO_DE_TUTOR',
      mascotaId: 'id-1',
      tutor: { tutorId: 't-2', numeroDocumento: '52345678', aceptaRecordatorios: false },
    });
    expect(datos.actualizadoEn).toMatch(/-05:00$/);
    expect(new Date(datos.actualizadoEn).getTime()).toBe(
      ocurridoEn.getTime() - (ocurridoEn.getTime() % 1000),
    );
  });

  it('atomicidad: si el outbox falla, la mascota sigue con su tutor y no queda historial', async () => {
    const { servicio, eventos, mascotas } = await conLuna();
    eventos.falla = new Error('outbox caído');
    await expect(
      servicio.cambiarTutor(actor(), 'id-1', { tutorId: 't-2', version: 1 }),
    ).rejects.toThrow('outbox caído');
    expect(mascotas.mascotas.get('id-1')).toMatchObject({ tutorId: 't-1', version: 1 });
    expect(mascotas.historial).toHaveLength(0);
    expect(eventos.publicados).toHaveLength(0);
  });

  it('atomicidad: si el historial falla, no se publica nada y la mascota no cambia', async () => {
    const { servicio, eventos, mascotas } = await conLuna();
    mascotas.falloAlAgregarHistorial = new Error('historial caído');
    await expect(
      servicio.cambiarTutor(actor(), 'id-1', { tutorId: 't-2', version: 1 }),
    ).rejects.toThrow('historial caído');
    expect(mascotas.mascotas.get('id-1')!.tutorId).toBe('t-1');
    expect(eventos.publicados).toHaveLength(0);
  });

  it('errores: mascota o tutor inexistentes (o de otra clínica), fallecida y versión', async () => {
    const { servicio, mascotas } = await conLuna();
    await expect(
      servicio.cambiarTutor(actor(), 'x', { tutorId: 't-2', version: 1 }),
    ).rejects.toThrow(MascotaNoEncontradaError);
    await expect(
      servicio.cambiarTutor(actor(), 'id-1', { tutorId: 't-x', version: 1 }),
    ).rejects.toThrow(TutorNoEncontradoError);
    await expect(
      servicio.cambiarTutor(actor(), 'id-1', { tutorId: 't-otra', version: 1 }),
    ).rejects.toThrow(TutorNoEncontradoError);
    await expect(
      servicio.cambiarTutor(actor(), 'id-1', { tutorId: 't-2', version: 7 }),
    ).rejects.toThrow(VersionEnConflictoError);
    mascotas.conflictosPendientes = 1;
    await expect(
      servicio.cambiarTutor(actor(), 'id-1', { tutorId: 't-2', version: 1 }),
    ).rejects.toThrow(VersionEnConflictoError);
    mascotas.mascotas.set('id-1', unaMascota({ id: 'id-1', estado: 'FALLECIDA', tutorId: 't-1' }));
    await expect(
      servicio.cambiarTutor(actor(), 'id-1', { tutorId: 't-2', version: 1 }),
    ).rejects.toThrow(MascotaFallecidaError);
  });

  it('transferir al mismo tutor es DATOS_INVALIDOS (no deja historial ni aviso)', async () => {
    const { servicio, eventos, mascotas } = await conLuna();
    await expect(
      servicio.cambiarTutor(actor(), 'id-1', { tutorId: 't-1', version: 1 }),
    ).rejects.toMatchObject({
      codigo: 'DATOS_INVALIDOS',
      detalles: [{ campo: 'tutorId', problema: 'Ese ya es el tutor de la mascota' }],
    });
    expect(mascotas.historial).toHaveLength(0);
    expect(eventos.publicados).toHaveLength(0);
  });

  it('varios cambios: el historial lista el más reciente primero', async () => {
    const { servicio } = await conLuna();
    await servicio.cambiarTutor(actor(), 'id-1', { tutorId: 't-2', version: 1 });
    await new Promise((r) => setTimeout(r, 5));
    const vista = await servicio.cambiarTutor(actor(), 'id-1', { tutorId: 't-1', version: 2 });
    expect(vista.historialDeTutor.map((c) => c.tutorNuevoId)).toEqual(['t-1', 't-2']);
  });
});
