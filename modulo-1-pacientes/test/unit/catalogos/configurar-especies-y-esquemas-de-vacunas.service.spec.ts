// Feature M1-001
// Caso de uso «Configurar especies y esquemas de vacunas» con puertos en memoria. Cada escenario de
// la spec lleva su nombre.
import { ConfigurarEspeciesYEsquemasDeVacunasService } from '../../../src/application/services/catalogos/configurar-especies-y-esquemas-de-vacunas.service';
import {
  DatosInvalidosError,
  ProhibidoError,
  VersionEnConflictoError,
} from '../../../src/domain/errors/error-dominio';
import { DosisDuplicadaError } from '../../../src/domain/errors/dosis-duplicada.error';
import { EspecieDuplicadaError } from '../../../src/domain/errors/especie-duplicada.error';
import { EspecieNoEncontradaError } from '../../../src/domain/errors/especie-no-encontrada.error';
import { RazaDuplicadaError } from '../../../src/domain/errors/raza-duplicada.error';
import { RazaNoEncontradaError } from '../../../src/domain/errors/raza-no-encontrada.error';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import {
  AlmacenCatalogos,
  DosisMemoria,
  EspeciesMemoria,
  EsquemasMemoria,
  GeneradorIdSecuencial,
  RazasMemoria,
} from '../../support/catalogos-memoria';
import { TransaccionMemoria } from '../../support/dobles';

const CLINICA_A = 'a0a0a0a0-0000-4000-8000-000000000001';
const CLINICA_B = 'b0b0b0b0-0000-4000-8000-000000000002';

const actorDe = (
  clinicaId: string | null = CLINICA_A,
  roles = ['ADMIN_CLINICA'],
  zonaHoraria = 'America/Bogota',
): UsuarioAutenticado => ({
  usuarioId: 'u-1',
  clinicaId,
  nombre: 'Ana',
  roles,
  sedes: [],
  zonaHoraria,
});

function armar() {
  const almacen = new AlmacenCatalogos();
  const transaccion = new TransaccionMemoria();
  transaccion.registrar(almacen);
  const esquemas = new EsquemasMemoria(almacen);
  const servicio = new ConfigurarEspeciesYEsquemasDeVacunasService(
    transaccion,
    new EspeciesMemoria(almacen),
    new RazasMemoria(almacen),
    esquemas,
    new DosisMemoria(almacen),
    new GeneradorIdSecuencial(),
  );
  const admin = actorDe();
  const especie = async (codigo: string, actor = admin) =>
    (await servicio.listarEspecies(actor, { incluirInactivas: true })).items.find(
      (e) => e.codigo === codigo,
    )!;
  return { almacen, transaccion, esquemas, servicio, admin, especie };
}

const dosis = (dosisCodigo: string, orden: number, intervaloDias?: number | null) => ({
  dosisCodigo,
  nombre: dosisCodigo,
  orden,
  edadMinimaSemanas: 6,
  intervaloDias,
});

describe('US1 · Especies y razas', () => {
  it('Siembra inicial: la primera consulta de una clínica crea las seis especies por defecto', async () => {
    const { servicio, admin, almacen } = armar();
    const { items } = await servicio.listarEspecies(admin, { incluirInactivas: false });
    expect(items.map((e) => e.codigo).sort()).toEqual(
      ['AVE', 'CANINO', 'FELINO', 'OTRO', 'REPTIL', 'ROEDOR'].sort(),
    );
    expect(items.every((e) => e.activa && e.razas.length === 0)).toBe(true);
    expect(almacen.siembras).toBe(1);
  });

  it('Siembra inicial: la siembra se asegura una sola vez por clínica y proceso, y es idempotente en la base', async () => {
    const { servicio, admin, almacen } = armar();
    await servicio.listarEspecies(admin, { incluirInactivas: false });
    await servicio.listarEspecies(admin, { incluirInactivas: false });
    await servicio.crearEspecie(admin, { codigo: 'EQUINO', nombre: 'Equino' });
    expect(almacen.siembras).toBe(1);
    await servicio.listarEspecies(actorDe(CLINICA_B), { incluirInactivas: false });
    expect(almacen.siembras).toBe(2);
    // Otro proceso (otro servicio) repite la siembra sin duplicar nada.
    const otro = new ConfigurarEspeciesYEsquemasDeVacunasService(
      new TransaccionMemoria(),
      new EspeciesMemoria(almacen),
      new RazasMemoria(almacen),
      new EsquemasMemoria(almacen),
      new DosisMemoria(almacen),
      new GeneradorIdSecuencial(),
    );
    await otro.listarEspecies(admin, { incluirInactivas: false });
    expect(almacen.especies.size).toBe(6 + 1 + 6);
  });

  it('un token sin clínica (superadministrador) no administra el catálogo → PROHIBIDO', async () => {
    const { servicio } = armar();
    const sinClinica = actorDe(null, ['SUPERADMIN']);
    await expect(servicio.listarEspecies(sinClinica, { incluirInactivas: false })).rejects.toThrow(
      ProhibidoError,
    );
    await expect(
      servicio.crearEspecie(sinClinica, { codigo: 'EQUINO', nombre: 'X' }),
    ).rejects.toThrow(ProhibidoError);
  });

  it('Crear especie: código repetido → ESPECIE_DUPLICADA; datos inválidos → DATOS_INVALIDOS', async () => {
    const { servicio, admin } = armar();
    const creada = await servicio.crearEspecie(admin, { codigo: 'EQUINO', nombre: 'Equino' });
    expect(creada).toMatchObject({ codigo: 'EQUINO', activa: true, version: 1, razas: [] });
    await expect(
      servicio.crearEspecie(admin, { codigo: 'EQUINO', nombre: 'Otro' }),
    ).rejects.toThrow(EspecieDuplicadaError);
    await expect(
      servicio.crearEspecie(admin, { codigo: 'CANINO', nombre: 'Perro' }),
    ).rejects.toThrow(EspecieDuplicadaError);
    await expect(servicio.crearEspecie(admin, { codigo: 'x', nombre: 'Perro' })).rejects.toThrow(
      DatosInvalidosError,
    );
  });

  it('Raza duplicada: Criollo dos veces en Canino → RAZA_DUPLICADA (sin distinguir mayúsculas); en otra especie sí se puede', async () => {
    const { servicio, admin, especie } = armar();
    const canino = await especie('CANINO');
    const felino = await especie('FELINO');
    await servicio.crearRaza(admin, canino.especieId, { nombre: 'Criollo' });
    await expect(
      servicio.crearRaza(admin, canino.especieId, { nombre: 'criollo ' }),
    ).rejects.toThrow(RazaDuplicadaError);
    await expect(
      servicio.crearRaza(admin, felino.especieId, { nombre: 'Criollo' }),
    ).resolves.toMatchObject({
      nombre: 'Criollo',
    });
  });

  it('Raza duplicada: el mensaje es «Ya existe esa raza para la especie.»', async () => {
    expect(new RazaDuplicadaError().message).toBe('Ya existe esa raza para la especie.');
    expect(new RazaDuplicadaError()).toMatchObject({ codigo: 'RAZA_DUPLICADA', http: 409 });
  });

  it('crear raza en una especie inexistente o de otra clínica → ESPECIE_NO_ENCONTRADA', async () => {
    const { servicio, admin, especie } = armar();
    const deA = await especie('CANINO');
    await servicio.listarEspecies(actorDe(CLINICA_B), { incluirInactivas: false });
    await expect(servicio.crearRaza(admin, 'no-existe', { nombre: 'X' })).rejects.toThrow(
      EspecieNoEncontradaError,
    );
    await expect(
      servicio.crearRaza(actorDe(CLINICA_B), deA.especieId, { nombre: 'X' }),
    ).rejects.toThrow(EspecieNoEncontradaError);
  });

  it('Desactivar raza: deja de ofrecerse, sigue para el administrador y no se borra', async () => {
    const { servicio, admin, especie, almacen } = armar();
    const ave = await especie('AVE');
    const raza = await servicio.crearRaza(admin, ave.especieId, { nombre: 'Canario' });
    const inactiva = await servicio.actualizarRaza(admin, raza.razaId, {
      nombre: 'Canario',
      activa: false,
      version: raza.version,
    });
    expect(inactiva).toMatchObject({ activa: false, version: 2 });
    const recepcion = actorDe(CLINICA_A, ['RECEPCIONISTA']);
    const ofrecidas = await servicio.listarEspecies(recepcion, { incluirInactivas: false });
    expect(ofrecidas.items.find((e) => e.codigo === 'AVE')!.razas).toEqual([]);
    const todas = await servicio.listarEspecies(admin, { incluirInactivas: true });
    expect(todas.items.find((e) => e.codigo === 'AVE')!.razas).toHaveLength(1);
    expect(almacen.razas.size).toBe(1);
  });

  it('Reactivar especie: vuelve a ofrecerse y conserva código e identidad', async () => {
    const { servicio, admin, especie } = armar();
    const reptil = await especie('REPTIL');
    const off = await servicio.actualizarEspecie(admin, reptil.especieId, {
      nombre: 'Reptil',
      activa: false,
      version: reptil.version,
    });
    const recepcion = actorDe(CLINICA_A, ['RECEPCIONISTA']);
    expect(
      (await servicio.listarEspecies(recepcion, { incluirInactivas: false })).items.map(
        (e) => e.codigo,
      ),
    ).not.toContain('REPTIL');
    const on = await servicio.actualizarEspecie(admin, reptil.especieId, {
      nombre: 'Reptil',
      activa: true,
      version: off.version,
    });
    expect(on).toMatchObject({
      especieId: reptil.especieId,
      activa: true,
      codigo: 'REPTIL',
      version: 3,
    });
    expect(
      (await servicio.listarEspecies(recepcion, { incluirInactivas: false })).items.map(
        (e) => e.codigo,
      ),
    ).toContain('REPTIL');
  });

  it('versión vieja → VERSION_EN_CONFLICTO; otra persona que se adelanta entre la lectura y el guardado también', async () => {
    const { servicio, admin, especie, almacen } = armar();
    const ave = await especie('AVE');
    await expect(
      servicio.actualizarEspecie(admin, ave.especieId, { nombre: 'Ave', activa: true, version: 9 }),
    ).rejects.toThrow(VersionEnConflictoError);
    almacen.conflictosPendientes = 1;
    await expect(
      servicio.actualizarEspecie(admin, ave.especieId, {
        nombre: 'Ave',
        activa: true,
        version: ave.version,
      }),
    ).rejects.toThrow(VersionEnConflictoError);
    const raza = await servicio.crearRaza(admin, ave.especieId, { nombre: 'Loro' });
    almacen.conflictosPendientes = 1;
    await expect(
      servicio.actualizarRaza(admin, raza.razaId, { nombre: 'Loro', activa: true, version: 1 }),
    ).rejects.toThrow(VersionEnConflictoError);
  });

  it('actualizar una raza inexistente → RAZA_NO_ENCONTRADA', async () => {
    const { servicio, admin } = armar();
    await expect(
      servicio.actualizarRaza(admin, 'no-existe', { nombre: 'X', activa: true, version: 1 }),
    ).rejects.toThrow(RazaNoEncontradaError);
  });

  it('solo el administrador pide las inactivas; los demás reciben PROHIBIDO', async () => {
    const { servicio } = armar();
    for (const rol of ['RECEPCIONISTA', 'VETERINARIO']) {
      const actor = actorDe(CLINICA_A, [rol]);
      await expect(servicio.listarEspecies(actor, { incluirInactivas: true })).rejects.toThrow(
        ProhibidoError,
      );
      await expect(
        servicio.listarEspecies(actor, { incluirInactivas: false }),
      ).resolves.toBeDefined();
    }
  });

  it('cada clínica tiene su catálogo: lo de A no aparece en B', async () => {
    const { servicio, admin, especie } = armar();
    const canino = await especie('CANINO');
    await servicio.crearRaza(admin, canino.especieId, { nombre: 'Pastor' });
    const deB = await especie('CANINO', actorDe(CLINICA_B));
    expect(deB.especieId).not.toBe(canino.especieId);
    expect(deB.razas).toEqual([]);
  });
});

describe('US2 · Esquema de vacunación', () => {
  it('Guardar esquema: queda vigente con las dosis y su código, el autor y la hora en la zona de la clínica', async () => {
    const { servicio, admin, especie, esquemas } = armar();
    esquemas.ahora = () => new Date('2026-12-01T20:30:00Z');
    const canino = await especie('CANINO');
    const r = await servicio.reemplazarEsquema(admin, canino.especieId, {
      nombre: 'Esquema canino',
      dosis: [dosis('MULTIPLE', 1, 21), dosis('RABIA', 2, 365)],
    });
    expect(r).toMatchObject({
      especieId: canino.especieId,
      nombre: 'Esquema canino',
      version: 1,
      actualizadoEn: '2026-12-01T15:30:00-05:00',
    });
    expect(r.dosis.map((d) => [d.dosisCodigo, d.intervaloDias, d.activa])).toEqual([
      ['MULTIPLE', 21, true],
      ['RABIA', 365, true],
    ]);
    const esquemaId = [...(await esquemasDe(esquemas, canino.especieId))][0];
    expect(esquemas.autorDe(esquemaId)).toBe('u-1');
    const otraZona = await servicio.obtenerEsquema(
      actorDe(CLINICA_A, ['VETERINARIO'], 'America/Mexico_City'),
      canino.especieId,
    );
    expect(otraZona.actualizadoEn).toBe('2026-12-01T14:30:00-06:00');
  });

  it('Código repetido: DOSIS_DUPLICADA y el esquema anterior sigue igual', async () => {
    const { servicio, admin, especie } = armar();
    const canino = await especie('CANINO');
    const v1 = await servicio.reemplazarEsquema(admin, canino.especieId, {
      nombre: 'Esquema',
      dosis: [dosis('RABIA', 1, 365)],
    });
    await expect(
      servicio.reemplazarEsquema(admin, canino.especieId, {
        nombre: 'Otro nombre',
        version: v1.version,
        dosis: [dosis('RABIA', 1, 365), dosis('RABIA', 2, 30)],
      }),
    ).rejects.toThrow(DosisDuplicadaError);
    expect(await servicio.obtenerEsquema(admin, canino.especieId)).toEqual(v1);
  });

  it('Cambio de intervalo: el reemplazo solo escribe en el esquema y sus dosis (no hay nada que recalcular)', async () => {
    const { servicio, admin, especie, almacen } = armar();
    const canino = await especie('CANINO');
    const v1 = await servicio.reemplazarEsquema(admin, canino.especieId, {
      nombre: 'Esquema',
      dosis: [dosis('RABIA', 1, 365)],
    });
    const antes = { especies: new Map(almacen.especies), razas: new Map(almacen.razas) };
    await servicio.reemplazarEsquema(admin, canino.especieId, {
      nombre: 'Esquema',
      version: v1.version,
      dosis: [dosis('RABIA', 1, 180)],
    });
    expect(almacen.especies).toEqual(antes.especies);
    expect(almacen.razas).toEqual(antes.razas);
  });

  it('sin esquema guardado: versión 0 y sin dosis; la especie debe existir', async () => {
    const { servicio, admin, especie } = armar();
    const aves = await especie('AVE');
    expect(await servicio.obtenerEsquema(admin, aves.especieId)).toEqual({
      especieId: aves.especieId,
      nombre: null,
      version: 0,
      actualizadoEn: null,
      dosis: [],
    });
    await expect(servicio.obtenerEsquema(admin, 'no-existe')).rejects.toThrow(
      EspecieNoEncontradaError,
    );
    await expect(
      servicio.reemplazarEsquema(admin, 'no-existe', { nombre: 'X', dosis: [] }),
    ).rejects.toThrow(EspecieNoEncontradaError);
  });

  it('versiones: existente sin versión → DATOS_INVALIDOS; versión vieja → VERSION_EN_CONFLICTO; sin esquema, versión 0 se acepta y otra no', async () => {
    const { servicio, admin, especie, almacen } = armar();
    const canino = await especie('CANINO');
    await expect(
      servicio.reemplazarEsquema(admin, canino.especieId, { nombre: 'X', version: 3, dosis: [] }),
    ).rejects.toThrow(VersionEnConflictoError);
    const v1 = await servicio.reemplazarEsquema(admin, canino.especieId, {
      nombre: 'X',
      version: 0,
      dosis: [dosis('RABIA', 1)],
    });
    await expect(
      servicio.reemplazarEsquema(admin, canino.especieId, { nombre: 'X', dosis: [] }),
    ).rejects.toThrow(DatosInvalidosError);
    await expect(
      servicio.reemplazarEsquema(admin, canino.especieId, {
        nombre: 'X',
        version: v1.version + 1,
        dosis: [],
      }),
    ).rejects.toThrow(VersionEnConflictoError);
    almacen.conflictosPendientes = 1;
    await expect(
      servicio.reemplazarEsquema(admin, canino.especieId, {
        nombre: 'X',
        version: v1.version,
        dosis: [dosis('RABIA', 1)],
      }),
    ).rejects.toThrow(VersionEnConflictoError);
  });

  it('NFR-001: si falla el guardado de las dosis, el rollback deja el esquema anterior (cabecera y dosis)', async () => {
    const { servicio, admin, especie, almacen } = armar();
    const canino = await especie('CANINO');
    const v1 = await servicio.reemplazarEsquema(admin, canino.especieId, {
      nombre: 'Esquema',
      dosis: [dosis('RABIA', 1, 365)],
    });
    almacen.falloAlGuardarDosis = new Error('caída');
    await expect(
      servicio.reemplazarEsquema(admin, canino.especieId, {
        nombre: 'Nuevo',
        version: v1.version,
        dosis: [dosis('RABIA', 1, 90), dosis('TRIPLE', 2, 21)],
      }),
    ).rejects.toThrow('caída');
    almacen.falloAlGuardarDosis = null;
    expect(await servicio.obtenerEsquema(admin, canino.especieId)).toEqual(v1);
  });

  it('Caso límite: quitar una dosis la marca inactiva (no se borra) y una dosis sin intervalo queda con intervalo nulo', async () => {
    const { servicio, admin, especie, almacen } = armar();
    const canino = await especie('CANINO');
    const v1 = await servicio.reemplazarEsquema(admin, canino.especieId, {
      nombre: 'Esquema',
      dosis: [dosis('MULTIPLE', 1, 21), dosis('RABIA', 2, 365), dosis('ULTIMA', 3, null)],
    });
    expect(v1.dosis.find((d) => d.dosisCodigo === 'ULTIMA')!.intervaloDias).toBeNull();
    const v2 = await servicio.reemplazarEsquema(admin, canino.especieId, {
      nombre: 'Esquema',
      version: v1.version,
      dosis: [dosis('RABIA', 1, 365)],
    });
    expect(v2.dosis.map((d) => [d.dosisCodigo, d.activa]).sort()).toEqual([
      ['MULTIPLE', false],
      ['RABIA', true],
      ['ULTIMA', false],
    ]);
    expect(almacen.dosis.size).toBe(3);
  });
});

async function esquemasDe(esquemas: EsquemasMemoria, especieId: string): Promise<string[]> {
  const ids: string[] = [];
  for (const clinica of [CLINICA_A, CLINICA_B]) {
    const c = await esquemas.buscarPorEspecie(clinica, especieId);
    if (c) ids.push(c.id);
  }
  return ids;
}
