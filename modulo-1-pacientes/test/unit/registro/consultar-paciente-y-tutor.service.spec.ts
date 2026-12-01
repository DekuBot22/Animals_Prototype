// Feature M1-006
// Dominio (`FichaResumidaPaciente`) y caso de uso «Consultar paciente y tutor» (S-M1-01) con los
// dobles en memoria de los accesos a datos (sin Nest, sin Prisma). Solo lectura: ninguna consulta
// escribe ni publica nada.
import { ConsultarPacienteYTutorService } from '../../../src/application/services/registro/consultar-paciente-y-tutor.service';
import { BusquedaMuyCortaError } from '../../../src/domain/errors/busqueda-muy-corta.error';
import { DatosInvalidosError, ProhibidoError } from '../../../src/domain/errors/error-dominio';
import { MascotaNoEncontradaError } from '../../../src/domain/errors/mascota-no-encontrada.error';
import { TutorNoEncontradoError } from '../../../src/domain/errors/tutor-no-encontrado.error';
import { Especie } from '../../../src/domain/model/catalogos/especie';
import { Raza } from '../../../src/domain/model/catalogos/raza';
import {
  FichaResumidaPaciente,
  tutorParaFacturacion,
} from '../../../src/domain/model/registro/ficha-resumida-paciente';
import { Tutor } from '../../../src/domain/model/registro/tutor';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { AlmacenCatalogos, EspeciesMemoria, RazasMemoria } from '../../support/catalogos-memoria';
import { unaMascota } from '../../support/mascota-ejemplo';
import { AlmacenMascotas, MascotasMemoria } from '../../support/mascotas-memoria';
import { PacientesMemoria } from '../../support/pacientes-memoria';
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

const unTutor = (cambios: Record<string, unknown> = {}): Tutor =>
  Tutor.crear(
    {
      id: 't-1',
      clinicaId: 'c-1',
      tipoDocumento: 'CC',
      numeroDocumento: '1082345678',
      nombres: 'Ana',
      apellidos: 'Pérez',
      email: 'ana@example.com',
      telefono: '3001234567',
      direccion: 'Calle 1 # 2-3',
      ciudad: 'Santa Marta',
      aceptaRecordatorios: true,
      ...cambios,
    },
    new Date('2026-12-03T15:00:00Z'),
  );
const unaEspecie = (cambios: Record<string, unknown> = {}) =>
  new Especie({
    id: 'e-1',
    clinicaId: 'c-1',
    codigo: 'CANINO',
    nombre: 'Canino',
    activa: true,
    version: 1,
    ...cambios,
  });
const unaRaza = (cambios: Record<string, unknown> = {}) =>
  new Raza({
    id: 'r-1',
    clinicaId: 'c-1',
    especieId: 'e-1',
    nombre: 'Labrador',
    activa: true,
    version: 1,
    ...cambios,
  });

function crear() {
  const mascotas = new AlmacenMascotas();
  const tutores = new AlmacenTutores();
  const catalogos = new AlmacenCatalogos();
  tutores.tutores.set('t-1', unTutor());
  tutores.tutores.set(
    't-2',
    unTutor({ id: 't-2', numeroDocumento: '52987654', nombres: 'Carlos' }),
  );
  tutores.tutores.set(
    't-otra',
    unTutor({ id: 't-otra', clinicaId: 'c-2', numeroDocumento: '1082399999', nombres: 'Otra' }),
  );
  catalogos.especies.set('e-1', unaEspecie());
  catalogos.especies.set('e-otra', unaEspecie({ id: 'e-otra', clinicaId: 'c-2' }));
  catalogos.razas.set('r-1', unaRaza());
  mascotas.mascotas.set(
    'm-1',
    unaMascota({
      id: 'm-1',
      razaId: 'r-1',
      alergias: 'Penicilina',
      alertaComportamiento: 'Muerde',
    }),
  );
  mascotas.mascotas.set(
    'm-fallecida',
    unaMascota({
      id: 'm-fallecida',
      nombre: 'Rocky',
      numeroHistoria: 'HC-000002',
      microchip: null,
      estado: 'FALLECIDA',
      tutorId: 't-2',
    }),
  );
  mascotas.mascotas.set(
    'm-otra',
    unaMascota({
      id: 'm-otra',
      clinicaId: 'c-2',
      tutorId: 't-otra',
      especieId: 'e-otra',
      microchip: null,
    }),
  );
  const busqueda = new PacientesMemoria(mascotas, tutores, catalogos);
  const servicio = new ConsultarPacienteYTutorService(
    busqueda,
    new MascotasMemoria(mascotas),
    new TutoresMemoria(tutores),
    new EspeciesMemoria(catalogos),
    new RazasMemoria(catalogos),
  );
  return { servicio, mascotas, tutores, catalogos, busqueda };
}

describe('FichaResumidaPaciente (dominio)', () => {
  it('compone mascota + tutor + alertas con los campos del contrato y sin datos clínicos (FR-003, FR-004)', () => {
    const ficha = FichaResumidaPaciente.componer(
      unaMascota({ razaId: 'r-1', alergias: 'Penicilina', condicionesCronicas: 'Diabetes' }),
      unTutor(),
      unaEspecie(),
      unaRaza(),
    ).vista();
    expect(ficha).toEqual({
      mascota: {
        mascotaId: 'm-1',
        numeroHistoria: 'HC-000001',
        nombre: 'Luna',
        especie: { codigo: 'CANINO', nombre: 'Canino' },
        raza: 'Labrador',
        sexo: 'HEMBRA',
        fechaNacimiento: '2023-05-14',
        tamano: 'MEDIANO',
        pesoKg: '12.00',
        esterilizado: false,
        estado: 'ACTIVA',
        alertas: [
          { tipo: 'ALERGIA', texto: 'Penicilina' },
          { tipo: 'CONDICION_CRONICA', texto: 'Diabetes' },
        ],
      },
      tutor: {
        tutorId: 't-1',
        nombre: 'Ana Pérez',
        tipoDocumento: 'CC',
        numeroDocumento: '1082345678',
        telefono: '3001234567',
        email: 'ana@example.com',
        aceptaRecordatorios: true,
      },
    });
  });

  it('una mascota sin raza ni alertas trae raza nula y alertas vacías', () => {
    const v = FichaResumidaPaciente.componer(unaMascota(), unTutor(), unaEspecie(), null).vista();
    expect(v.mascota.raza).toBeNull();
    expect(v.mascota.alertas).toEqual([]);
  });

  it.each([
    [
      'tutor de otra clínica',
      () => [unaMascota(), unTutor({ clinicaId: 'c-2' }), unaEspecie(), null],
    ],
    [
      'tutor que no es el de la mascota',
      () => [unaMascota(), unTutor({ id: 't-9' }), unaEspecie(), null],
    ],
    ['sin tutor', () => [unaMascota(), null, unaEspecie(), null]],
    [
      'especie de otra clínica',
      () => [unaMascota(), unTutor(), unaEspecie({ clinicaId: 'c-2' }), null],
    ],
    ['sin especie', () => [unaMascota(), unTutor(), null, null]],
    ['raza que falta', () => [unaMascota({ razaId: 'r-1' }), unTutor(), unaEspecie(), null]],
    [
      'raza de otra especie',
      () => [unaMascota({ razaId: 'r-1' }), unTutor(), unaEspecie(), unaRaza({ especieId: 'e-9' })],
    ],
    ['raza sin que la mascota la tenga', () => [unaMascota(), unTutor(), unaEspecie(), unaRaza()]],
  ] as const)('SC-002: %s no se expone (MASCOTA_NO_ENCONTRADA)', (_nombre, datos) => {
    const [m, t, e, r] = datos() as unknown as Parameters<typeof FichaResumidaPaciente.componer>;
    expect(() => FichaResumidaPaciente.componer(m, t, e, r)).toThrow(MascotaNoEncontradaError);
  });

  it('el tutor para facturación trae documento, dirección, ciudad y correo', () => {
    expect(tutorParaFacturacion(unTutor())).toEqual({
      tutorId: 't-1',
      tipoDocumento: 'CC',
      numeroDocumento: '1082345678',
      nombre: 'Ana Pérez',
      email: 'ana@example.com',
      telefono: '3001234567',
      direccion: 'Calle 1 # 2-3',
      ciudad: 'Santa Marta',
      aceptaRecordatorios: true,
    });
  });

  it('un NIT lleva la razón social como nombre', () => {
    const t = unTutor({
      tipoDocumento: 'NIT',
      numeroDocumento: '900123456',
      nombres: 'Patitas SAS',
      apellidos: undefined,
    });
    expect(tutorParaFacturacion(t).nombre).toBe('Patitas SAS');
  });
});

describe('ConsultarPacienteYTutorService · búsqueda', () => {
  it('Búsqueda: «10823» (documento del tutor) trae a Luna con su tutor (escenario 1)', async () => {
    const { servicio } = crear();
    const r = await servicio.buscar(actor(), { q: '10823' });
    expect(r.total).toBe(1);
    expect(r.items[0]).toMatchObject({
      mascotaId: 'm-1',
      nombre: 'Luna',
      especie: { codigo: 'CANINO', nombre: 'Canino' },
      raza: 'Labrador',
      estado: 'ACTIVA',
      tutor: { tutorId: 't-1', nombre: 'Ana Pérez', tipoDocumento: 'CC' },
    });
  });

  it.each([
    ['nombre de la mascota sin mayúsculas', 'luna', 'm-1'],
    ['número de historia', 'hc-000001', 'm-1'],
    ['microchip', '985112003456', 'm-1'],
    ['nombre del tutor sin tildes', 'perez', 'm-1'],
    ['documento del tutor', '52987654', 'm-fallecida'],
  ])('FR-002: por %s', async (_nombre, q, esperada) => {
    const { servicio } = crear();
    const r = await servicio.buscar(actor(), { q });
    expect(r.items.map((i) => i.mascotaId)).toContain(esperada);
  });

  it('las mascotas FALLECIDA aparecen con su estado', async () => {
    const { servicio } = crear();
    const r = await servicio.buscar(actor(), { q: 'rocky' });
    expect(r.items).toHaveLength(1);
    expect(r.items[0].estado).toBe('FALLECIDA');
  });

  it('SC-002: no devuelve nada de otra clínica, ni por su documento', async () => {
    const { servicio } = crear();
    expect((await servicio.buscar(actor(), { q: '1082399999' })).total).toBe(0);
    expect((await servicio.buscar(actor({ clinicaId: 'c-2' }), { q: '1082399999' })).total).toBe(1);
  });

  it.each([undefined, '', ' ', 'a', ' a ', 42])(
    '«%s» es BUSQUEDA_MUY_CORTA y no consulta',
    async (q) => {
      const { servicio, busqueda } = crear();
      await expect(servicio.buscar(actor(), { q })).rejects.toThrow(BusquedaMuyCortaError);
      expect(busqueda.llamadas).toBe(0);
    },
  );

  it('la paginación inválida es DATOS_INVALIDOS; el máximo son 100 por página', async () => {
    const { servicio } = crear();
    await expect(servicio.buscar(actor(), { q: 'luna', tamanoPagina: '101' })).rejects.toThrow(
      DatosInvalidosError,
    );
    await expect(servicio.buscar(actor(), { q: 'luna', pagina: '0' })).rejects.toThrow(
      DatosInvalidosError,
    );
    const r = await servicio.buscar(actor(), { q: 'luna', tamanoPagina: '100' });
    expect(r.tamanoPagina).toBe(100);
  });

  it('un token sin clínica es PROHIBIDO', async () => {
    const { servicio } = crear();
    await expect(servicio.buscar(actor({ clinicaId: null }), { q: 'luna' })).rejects.toThrow(
      ProhibidoError,
    );
  });
});

describe('ConsultarPacienteYTutorService · ficha y tutor', () => {
  it('Ficha con alertas: Luna con alergia a penicilina trae la alerta (escenario 2)', async () => {
    const { servicio } = crear();
    const f = await servicio.fichaDelPaciente(actor(), 'm-1');
    expect(f.mascota.alertas).toEqual([
      { tipo: 'ALERGIA', texto: 'Penicilina' },
      { tipo: 'COMPORTAMIENTO', texto: 'Muerde' },
    ]);
    expect(f.tutor.nombre).toBe('Ana Pérez');
  });

  it('una fallecida se consulta con su estado', async () => {
    const { servicio } = crear();
    expect((await servicio.fichaDelPaciente(actor(), 'm-fallecida')).mascota.estado).toBe(
      'FALLECIDA',
    );
  });

  it('Mascota de otra clínica: MASCOTA_NO_ENCONTRADA como si no existiera (escenario 3)', async () => {
    const { servicio } = crear();
    await expect(servicio.fichaDelPaciente(actor(), 'm-otra')).rejects.toThrow(
      MascotaNoEncontradaError,
    );
    await expect(servicio.fichaDelPaciente(actor(), 'no-existe')).rejects.toThrow(
      MascotaNoEncontradaError,
    );
  });

  it('Datos de facturación: documento, dirección y correo vigentes tras editar al tutor (escenario 4)', async () => {
    const { servicio, tutores } = crear();
    tutores.tutores.set('t-1', unTutor({ email: 'nuevo@example.com', direccion: 'Carrera 5' }));
    const t = await servicio.tutor(actor(), 't-1');
    expect(t).toMatchObject({
      numeroDocumento: '1082345678',
      direccion: 'Carrera 5',
      email: 'nuevo@example.com',
    });
  });

  it('un tutor de otra clínica es TUTOR_NO_ENCONTRADO', async () => {
    const { servicio } = crear();
    await expect(servicio.tutor(actor(), 't-otra')).rejects.toThrow(TutorNoEncontradoError);
  });

  it('un token sin clínica es PROHIBIDO en la ficha y en el tutor', async () => {
    const { servicio } = crear();
    await expect(servicio.fichaDelPaciente(actor({ clinicaId: null }), 'm-1')).rejects.toThrow(
      ProhibidoError,
    );
    await expect(servicio.tutor(actor({ clinicaId: null }), 't-1')).rejects.toThrow(ProhibidoError);
  });

  it('SC-002: si los datos de la mascota apuntaran a un tutor de otra clínica, no se mezcla nada', async () => {
    const { servicio, mascotas } = crear();
    mascotas.mascotas.set('m-1', unaMascota({ id: 'm-1', tutorId: 't-otra' }));
    await expect(servicio.fichaDelPaciente(actor(), 'm-1')).rejects.toThrow(
      MascotaNoEncontradaError,
    );
  });
});
