// Feature M1-014
// Unitarias de M1-014: el dominio de la adenda (texto de 10 a 2000 caracteres, inmutabilidad) y el caso
// de uso con puertos en memoria: orden de los errores, que la atención no se toca (BR-001), autor y hora
// de la base de datos y que cualquier veterinario de la clínica puede agregar. Sin Nest ni base.
import { AdendaSoloFinalizadaError } from '../../../src/domain/errors/adenda-solo-finalizada.error';
import { AtencionNoEncontradaError } from '../../../src/domain/errors/atencion-no-encontrada.error';
import { DatosInvalidosError, ProhibidoError } from '../../../src/domain/errors/error-dominio';
import { AgregarAdendaService } from '../../../src/application/services/clinica/agregar-adenda.service';
import {
  Adenda,
  LARGO_MAXIMO_ADENDA,
  validarTextoDeAdenda,
} from '../../../src/domain/model/clinica/adenda';
import { Atencion } from '../../../src/domain/model/clinica/atencion';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import type { AtencionRepositoryPort } from '../../../src/domain/ports/out/clinica/atencion.repository.port';
import { AdendasMemoria, AlmacenAdendas } from '../../support/adendas-memoria';
import { RelojFijo } from '../../support/atenciones-memoria';

const CLINICA = 'c-1';
const HORA_DB = new Date('2026-12-03T14:30:00Z');
const actor = (cambios: Partial<UsuarioAutenticado> = {}): UsuarioAutenticado => ({
  usuarioId: 'v-2',
  clinicaId: CLINICA,
  nombre: 'Dr. Carlos Ruiz',
  roles: ['VETERINARIO'],
  sedes: [],
  zonaHoraria: 'America/Bogota',
  ...cambios,
});

const borrador = (id: string, clinicaId = CLINICA): Atencion =>
  Atencion.iniciar(
    {
      id,
      clinicaId,
      sedeId: 's-1',
      mascotaId: 'm-1',
      tutorId: 't-1',
      tipo: 'CONSULTA',
      veterinarioId: 'v-1',
      veterinarioNombre: 'Dra. Laura Gómez',
    },
    new Date('2026-12-01T10:00:00Z'),
  );
const finalizada = (id: string, clinicaId = CLINICA): Atencion =>
  borrador(id, clinicaId)
    .conBorrador({ motivo: 'Vómito' })
    .finalizar(new Date('2026-12-01T11:00:00Z'));

function armar(atenciones: Atencion[]) {
  const almacen = new AlmacenAdendas();
  const lecturas: string[] = [];
  const repoAtenciones = {
    buscar: async (clinicaId: string, id: string) =>
      atenciones.find((a) => a.id === id && a.clinicaId === clinicaId) ?? null,
  } as unknown as AtencionRepositoryPort;
  // Cualquier otra operación del puerto (guardar, finalizar, descartar...) fallaría: el servicio no la usa.
  const protegido = new Proxy(repoAtenciones, {
    get(destino, propiedad) {
      lecturas.push(String(propiedad));
      return (destino as unknown as Record<string, unknown>)[String(propiedad)];
    },
  });
  let n = 0;
  const servicio = new AgregarAdendaService(
    protegido,
    new AdendasMemoria(almacen, new RelojFijo(HORA_DB)),
    { nuevoId: () => `d-${++n}` },
  );
  return { servicio, almacen, lecturas };
}

describe('validarTextoDeAdenda (FR-001)', () => {
  it('acepta de 10 a 2000 caracteres y devuelve el texto sin espacios de los extremos', () => {
    expect(validarTextoDeAdenda('El peso correcto es 12,8 kg')).toBe('El peso correcto es 12,8 kg');
    expect(validarTextoDeAdenda('a'.repeat(10))).toHaveLength(10);
    expect(validarTextoDeAdenda('a'.repeat(LARGO_MAXIMO_ADENDA))).toHaveLength(LARGO_MAXIMO_ADENDA);
    expect(validarTextoDeAdenda('   1234567890   ')).toBe('1234567890');
  });

  it.each([
    ['5 caracteres', 'Corto'],
    ['9 caracteres', '123456789'],
    ['2001 caracteres', 'a'.repeat(LARGO_MAXIMO_ADENDA + 1)],
    ['solo espacios', ' '.repeat(50)],
    ['10 caracteres con espacios de los extremos que no cuentan', '  123456789  '],
    ['un número', 1234567890],
    ['nulo', null],
    ['ausente', undefined],
  ])('rechaza con DATOS_INVALIDOS y el campo texto: %s', (_caso, texto) => {
    try {
      validarTextoDeAdenda(texto);
      throw new Error('no rechazó');
    } catch (e) {
      expect(e).toBeInstanceOf(DatosInvalidosError);
      expect((e as DatosInvalidosError).detalles).toEqual([
        { campo: 'texto', problema: expect.any(String) },
      ]);
    }
  });

  it('cuenta caracteres, no unidades UTF-16 (un emoji cuenta uno)', () => {
    expect(() => validarTextoDeAdenda('😀'.repeat(9))).toThrow(DatosInvalidosError);
    expect(validarTextoDeAdenda('😀'.repeat(10))).toHaveLength(20);
  });
});

describe('Adenda (FR-003: inmutable)', () => {
  it('la clase no tiene operaciones de cambio y sus campos son de solo lectura', () => {
    const adenda = new Adenda({
      id: 'd-1',
      clinicaId: CLINICA,
      atencionId: 'a-1',
      texto: 'Texto de la adenda',
      autorId: 'v-1',
      autorNombre: 'Dra. Laura Gómez',
      creadaEn: HORA_DB,
    });
    const metodos = Object.getOwnPropertyNames(Object.getPrototypeOf(adenda)).filter(
      (n) => n !== 'constructor',
    );
    expect(metodos).toEqual([]);
  });
});

describe('AgregarAdendaService', () => {
  it('Adenda: guarda el texto con el autor del token y la hora de la base, y devuelve la hora de la clínica', async () => {
    const { servicio, almacen } = armar([finalizada('a-1')]);
    const res = await servicio.agregar(actor(), 'a-1', { texto: 'El peso correcto es 12,8 kg' });
    expect(res).toEqual({ adendaId: 'd-1', creadaEn: '2026-12-03T09:30:00-05:00' });
    expect(almacen.adendas).toHaveLength(1);
    expect(almacen.adendas[0]).toMatchObject({
      clinicaId: CLINICA,
      atencionId: 'a-1',
      texto: 'El peso correcto es 12,8 kg',
      autorId: 'v-2',
      autorNombre: 'Dr. Carlos Ruiz',
      creadaEn: HORA_DB,
    });
  });

  it('Caso límite: un veterinario distinto del autor de la atención puede agregarla', async () => {
    const { servicio } = armar([finalizada('a-1')]);
    // La atención es de v-1; el actor es v-2.
    await expect(
      servicio.agregar(actor({ usuarioId: 'v-2' }), 'a-1', {
        texto: 'Aclaración de otro veterinario',
      }),
    ).resolves.toMatchObject({ adendaId: 'd-1' });
  });

  it('Borrador: se rechaza con ADENDA_SOLO_FINALIZADA y no se escribe nada', async () => {
    const { servicio, almacen } = armar([borrador('b-1')]);
    const error = await servicio
      .agregar(actor(), 'b-1', { texto: 'Aclaración sobre un borrador' })
      .catch((e) => e);
    expect(error).toBeInstanceOf(AdendaSoloFinalizadaError);
    expect(error).toMatchObject({
      codigo: 'ADENDA_SOLO_FINALIZADA',
      http: 409,
      message: 'Solo se agregan adendas a atenciones finalizadas.',
    });
    expect(almacen.escrituras).toBe(0);
  });

  it('Texto corto: DATOS_INVALIDOS y no se escribe nada', async () => {
    const { servicio, almacen } = armar([finalizada('a-1')]);
    await expect(servicio.agregar(actor(), 'a-1', { texto: 'Corto' })).rejects.toBeInstanceOf(
      DatosInvalidosError,
    );
    expect(almacen.escrituras).toBe(0);
  });

  it('orden de los errores: la atención no existe → es un borrador → el texto no vale', async () => {
    const { servicio } = armar([borrador('b-1'), finalizada('a-1')]);
    await expect(servicio.agregar(actor(), 'no-existe', { texto: 'x' })).rejects.toBeInstanceOf(
      AtencionNoEncontradaError,
    );
    await expect(servicio.agregar(actor(), 'b-1', { texto: 'x' })).rejects.toBeInstanceOf(
      AdendaSoloFinalizadaError,
    );
    await expect(servicio.agregar(actor(), 'a-1', { texto: 'x' })).rejects.toBeInstanceOf(
      DatosInvalidosError,
    );
  });

  it('una atención de otra clínica no existe para quien pregunta', async () => {
    const { servicio, almacen } = armar([finalizada('a-1', 'otra-clinica')]);
    await expect(
      servicio.agregar(actor(), 'a-1', { texto: 'Aclaración que no corresponde' }),
    ).rejects.toBeInstanceOf(AtencionNoEncontradaError);
    expect(almacen.escrituras).toBe(0);
  });

  it('sin clínica en el token: PROHIBIDO', async () => {
    const { servicio } = armar([finalizada('a-1')]);
    await expect(
      servicio.agregar(actor({ clinicaId: null }), 'a-1', { texto: 'Aclaración sin clínica' }),
    ).rejects.toBeInstanceOf(ProhibidoError);
  });

  it('BR-001: el servicio solo lee la atención (ninguna otra operación del acceso a datos de la atención)', async () => {
    const { servicio, lecturas } = armar([finalizada('a-1')]);
    await servicio.agregar(actor(), 'a-1', { texto: 'Aclaración que no toca la atención' });
    expect(new Set(lecturas)).toEqual(new Set(['buscar']));
  });
});
