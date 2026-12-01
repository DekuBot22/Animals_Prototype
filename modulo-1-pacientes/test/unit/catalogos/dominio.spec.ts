// Feature M1-001
// Dominio del catálogo: especie, raza y esquema de vacunación (sin NestJS ni Prisma).
import { DosisDuplicadaError } from '../../../src/domain/errors/dosis-duplicada.error';
import { DatosInvalidosError } from '../../../src/domain/errors/error-dominio';
import { ESPECIES_POR_DEFECTO, Especie } from '../../../src/domain/model/catalogos/especie';
import {
  DosisEsquema,
  EsquemaVacunacion,
  sumarDias,
} from '../../../src/domain/model/catalogos/esquema-vacunacion';
import { claveDeNombreDeRaza, Raza } from '../../../src/domain/model/catalogos/raza';
import { GeneradorIdSecuencial } from '../../support/catalogos-memoria';

const CLINICA = 'c-1';
const detallesDe = (fn: () => unknown): string[] => {
  try {
    fn();
  } catch (error) {
    if (error instanceof DatosInvalidosError) return (error.detalles ?? []).map((d) => d.campo);
    throw error;
  }
  return [];
};

describe('Especie', () => {
  it('FR-001: las especies por defecto son Canino, Felino, Ave, Roedor, Reptil y Otro, con códigos válidos', () => {
    expect(ESPECIES_POR_DEFECTO.map((e) => e.codigo)).toEqual([
      'CANINO',
      'FELINO',
      'AVE',
      'ROEDOR',
      'REPTIL',
      'OTRO',
    ]);
    for (const e of ESPECIES_POR_DEFECTO) {
      expect(() => Especie.crear({ id: 'e', clinicaId: CLINICA, ...e })).not.toThrow();
    }
  });

  it('nace activa, en versión 1 y con el nombre sin espacios de los extremos', () => {
    const e = Especie.crear({
      id: 'e-1',
      clinicaId: CLINICA,
      codigo: 'EQUINO',
      nombre: ' Equino ',
    });
    expect(e).toMatchObject({ activa: true, version: 1, nombre: 'Equino', codigo: 'EQUINO' });
  });

  it.each(['equino', 'EQ', 'ABCDEFGHIJKLMNOPQRSTU', 'EQUINO1', 'EQUI NO', ''])(
    'el código «%s» no cumple ^[A-Z_]{3,20}$',
    (codigo) => {
      expect(
        detallesDe(() => Especie.crear({ id: 'e', clinicaId: CLINICA, codigo, nombre: 'X' })),
      ).toEqual(['codigo']);
    },
  );

  it('acepta guion bajo y los límites de 3 y 20 caracteres', () => {
    for (const codigo of ['AVE', 'ABCDEFGHIJKLMNOPQRST', 'GATO_DOMESTICO']) {
      expect(() =>
        Especie.crear({ id: 'e', clinicaId: CLINICA, codigo, nombre: 'X' }),
      ).not.toThrow();
    }
  });

  it('el nombre es obligatorio y de hasta 100 caracteres', () => {
    const base = { id: 'e', clinicaId: CLINICA, codigo: 'EQUINO' };
    expect(detallesDe(() => Especie.crear({ ...base, nombre: '   ' }))).toEqual(['nombre']);
    expect(detallesDe(() => Especie.crear({ ...base, nombre: 'x'.repeat(101) }))).toEqual([
      'nombre',
    ]);
    expect(() => Especie.crear({ ...base, nombre: 'x'.repeat(100) })).not.toThrow();
  });

  it('conDatos renombra y activa o desactiva sin cambiar código, clínica ni versión leída (inmutable)', () => {
    const e = Especie.crear({ id: 'e-1', clinicaId: CLINICA, codigo: 'EQUINO', nombre: 'Equino' });
    const cambiada = e.conDatos({ nombre: 'Caballo', activa: false });
    expect(cambiada).toMatchObject({
      codigo: 'EQUINO',
      nombre: 'Caballo',
      activa: false,
      version: 1,
    });
    expect(e).toMatchObject({ nombre: 'Equino', activa: true });
    expect(detallesDe(() => e.conDatos({ nombre: '', activa: true }))).toEqual(['nombre']);
  });
});

describe('Raza', () => {
  it('nace activa en versión 1 y compara nombres sin distinguir mayúsculas ni espacios de los extremos', () => {
    const r = Raza.crear({ id: 'r', clinicaId: CLINICA, especieId: 'e', nombre: ' Criollo ' });
    expect(r).toMatchObject({ nombre: 'Criollo', activa: true, version: 1 });
    expect(claveDeNombreDeRaza(' CRIOLLO ')).toBe(claveDeNombreDeRaza('criollo'));
    expect(claveDeNombreDeRaza('Criollo')).not.toBe(claveDeNombreDeRaza('Criolla'));
  });

  it('el nombre es obligatorio; conDatos desactiva sin perder la especie', () => {
    expect(
      detallesDe(() => Raza.crear({ id: 'r', clinicaId: CLINICA, especieId: 'e', nombre: '' })),
    ).toEqual(['nombre']);
    const r = Raza.crear({ id: 'r', clinicaId: CLINICA, especieId: 'e', nombre: 'Criollo' });
    expect(r.conDatos({ nombre: 'Criollo', activa: false })).toMatchObject({
      especieId: 'e',
      activa: false,
    });
  });
});

describe('EsquemaVacunacion', () => {
  const nuevoId = () => new GeneradorIdSecuencial().nuevoId();
  const dosis = (dosisCodigo: string, orden: number, intervaloDias?: number | null) => ({
    dosisCodigo,
    nombre: dosisCodigo.toLowerCase(),
    orden,
    edadMinimaSemanas: 6,
    intervaloDias,
  });
  const crear = (d: ReturnType<typeof dosis>[]) =>
    EsquemaVacunacion.crear(
      { id: 'esq-1', clinicaId: CLINICA, especieId: 'e', nombre: 'Esquema', dosis: d },
      nuevoId,
    );

  it('crea el esquema en versión 1 con las dosis activas y por orden', () => {
    const esquema = crear([dosis('RABIA', 2, 365), dosis('MULTIPLE', 1, 21)]);
    expect(esquema.version).toBe(1);
    expect(esquema.dosis.map((d) => [d.dosisCodigo, d.activa])).toEqual([
      ['MULTIPLE', true],
      ['RABIA', true],
    ]);
    expect(esquema.dosisActivas()).toHaveLength(2);
    expect(esquema.dosisPorCodigo('RABIA')?.intervaloDias).toBe(365);
    expect(esquema.dosisPorCodigo('NO_EXISTE')).toBeUndefined();
  });

  it('BR-001 / Código repetido: dos dosis con el mismo código lanzan DOSIS_DUPLICADA', () => {
    expect(() => crear([dosis('RABIA', 1, 365), dosis('RABIA', 2, 30)])).toThrow(
      DosisDuplicadaError,
    );
    const e = crear([dosis('RABIA', 1, 365)]);
    expect(() =>
      e.reemplazarCon({ nombre: 'X', dosis: [dosis('RABIA', 1), dosis('RABIA', 2)] }, nuevoId),
    ).toThrow(DosisDuplicadaError);
  });

  it('valida cada dosis y nombra el campo con su posición', () => {
    expect(
      detallesDe(() =>
        crear([
          { ...dosis('rabia', 1, 365) },
          { ...dosis('MULTIPLE', 0, 21) },
          { ...dosis('TRIPLE', 3, 0), edadMinimaSemanas: -2 },
          { ...dosis('OTRA', 4, 1.5) },
          { ...dosis('SIN_NOMBRE', 5), nombre: ' ' },
        ]),
      ),
    ).toEqual([
      'dosis.0.dosisCodigo',
      'dosis.1.orden',
      'dosis.2.edadMinimaSemanas',
      'dosis.2.intervaloDias',
      'dosis.3.intervaloDias',
      'dosis.4.nombre',
    ]);
    expect(
      detallesDe(() => crear(Array.from({ length: 51 }, (_, i) => dosis(`D${i}X`, i + 1)))),
    ).toEqual(['dosis']);
  });

  it('un esquema sin dosis es válido (retira todas las dosis); el nombre es obligatorio', () => {
    expect(crear([]).dosis).toEqual([]);
    expect(
      detallesDe(() =>
        EsquemaVacunacion.crear(
          { id: 'x', clinicaId: CLINICA, especieId: 'e', nombre: ' ', dosis: [] },
          nuevoId,
        ),
      ),
    ).toEqual(['nombre']);
  });

  it('FR-003 / BR-002: reemplazar conserva el id de la dosis con el mismo código y marca inactiva la que desaparece', () => {
    const ids = new GeneradorIdSecuencial();
    const v1 = EsquemaVacunacion.crear(
      {
        id: 'esq',
        clinicaId: CLINICA,
        especieId: 'e',
        nombre: 'Esquema',
        dosis: [dosis('MULTIPLE', 1, 21), dosis('RABIA', 2, 365)],
      },
      () => ids.nuevoId(),
    );
    const idRabia = v1.dosisPorCodigo('RABIA')!.id;
    const v2 = v1.reemplazarCon(
      { nombre: 'Esquema 2', dosis: [dosis('RABIA', 1, 180), dosis('TRIPLE', 2, 21)] },
      () => ids.nuevoId(),
    );
    expect(v2.nombre).toBe('Esquema 2');
    expect(v2.dosisPorCodigo('RABIA')).toMatchObject({
      id: idRabia,
      intervaloDias: 180,
      activa: true,
    });
    expect(v2.dosisPorCodigo('MULTIPLE')).toMatchObject({
      id: v1.dosisPorCodigo('MULTIPLE')!.id,
      activa: false,
      intervaloDias: 21,
    });
    expect(v2.dosisPorCodigo('TRIPLE')).toMatchObject({ activa: true });
    expect(v2.dosis).toHaveLength(3);
    // Inmutable: el esquema leído no cambió.
    expect(v1.dosisPorCodigo('RABIA')!.intervaloDias).toBe(365);
    // Una dosis retirada se reactiva al volver a pedirla, con la misma identidad.
    const v3 = v2.reemplazarCon(
      { nombre: 'Esquema 2', dosis: [dosis('MULTIPLE', 1, 30), dosis('RABIA', 2, 180)] },
      () => ids.nuevoId(),
    );
    expect(v3.dosisPorCodigo('MULTIPLE')).toMatchObject({
      id: v1.dosisPorCodigo('MULTIPLE')!.id,
      activa: true,
      intervaloDias: 30,
    });
    expect(v3.dosisPorCodigo('TRIPLE')!.activa).toBe(false);
  });
});

describe('próxima dosis', () => {
  const dosis = (intervaloDias: number | null) =>
    new DosisEsquema({
      id: 'd',
      dosisCodigo: 'RABIA',
      nombre: 'Rabia',
      orden: 1,
      edadMinimaSemanas: 12,
      intervaloDias,
      activa: true,
    });

  it('suma el intervalo en días a la fecha de aplicación', () => {
    expect(dosis(21).proximaDosisDesde('2026-12-01')).toBe('2026-12-22');
    expect(dosis(365).proximaDosisDesde('2026-12-01')).toBe('2027-12-01');
    expect(dosis(1).proximaDosisDesde('2026-12-31')).toBe('2027-01-01');
  });

  it('Una dosis sin intervalo es la última del esquema: no genera próxima dosis', () => {
    expect(dosis(null).proximaDosisDesde('2026-12-01')).toBeNull();
  });

  it('sumarDias cruza fin de mes y año bisiesto', () => {
    expect(sumarDias('2028-02-28', 1)).toBe('2028-02-29');
    expect(sumarDias('2027-02-28', 1)).toBe('2027-03-01');
    expect(sumarDias('2026-01-31', 30)).toBe('2026-03-02');
  });
});
