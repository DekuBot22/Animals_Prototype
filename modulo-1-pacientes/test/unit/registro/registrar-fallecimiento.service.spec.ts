// Feature M1-005
// Dominio (`Fallecimiento`, `Mascota.registrarFallecimiento`) y caso de uso «Registrar
// fallecimiento» con puertos simulados (sin Nest, sin Prisma, sin RabbitMQ). La mascota y el aviso
// van en la misma transacción en memoria, que revierte todo si algo falla.
import { RegistrarFallecimientoService } from '../../../src/application/services/registro/registrar-fallecimiento.service';
import {
  DatosInvalidosError,
  ProhibidoError,
  VersionEnConflictoError,
} from '../../../src/domain/errors/error-dominio';
import { FechaFallecimientoInvalidaError } from '../../../src/domain/errors/fecha-fallecimiento-invalida.error';
import { MascotaFallecidaError } from '../../../src/domain/errors/mascota-fallecida.error';
import { MascotaNoEncontradaError } from '../../../src/domain/errors/mascota-no-encontrada.error';
import { Fallecimiento } from '../../../src/domain/model/registro/fallecimiento';
import type { MascotaInactivadaDatos } from '../../../src/domain/model/registro/mascota-inactivada';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import type { MascotaEventosPort } from '../../../src/domain/ports/out/registro/mascota-eventos.port';
import { TransaccionMemoria } from '../../support/dobles';
import { unaMascota } from '../../support/mascota-ejemplo';
import { AlmacenMascotas, MascotasMemoria } from '../../support/mascotas-memoria';

const actor = (cambios: Partial<UsuarioAutenticado> = {}): UsuarioAutenticado => ({
  usuarioId: 'u-1',
  clinicaId: 'c-1',
  nombre: 'Ana',
  roles: ['RECEPCIONISTA'],
  sedes: [],
  zonaHoraria: 'America/Bogota',
  ...cambios,
});

class EventosFalsos implements MascotaEventosPort {
  publicados: Array<{ datos: MascotaInactivadaDatos; ocurridoEn: Date }> = [];
  falla: Error | null = null;
  async mascotaInactivada(datos: MascotaInactivadaDatos, ocurridoEn: Date): Promise<void> {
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

function crear(reloj?: () => Date) {
  const mascotas = new AlmacenMascotas();
  const eventos = new EventosFalsos();
  const transaccion = new TransaccionMemoria();
  [mascotas, eventos].forEach((a) => transaccion.registrar(a));
  mascotas.mascotas.set('m-1', unaMascota({ id: 'm-1', fechaNacimiento: '2024-03-10' }));
  mascotas.mascotas.set('m-otra', unaMascota({ id: 'm-otra', clinicaId: 'c-2' }));
  const servicio = new RegistrarFallecimientoService(
    transaccion,
    new MascotasMemoria(mascotas),
    eventos,
    reloj,
  );
  return { servicio, mascotas, eventos };
}

/** Un día antes de hoy en Bogotá (UTC-5, sin horario de verano), en `YYYY-MM-DD`. */
function diaRelativo(dias: number): string {
  const d = new Date(Date.now() - 5 * 3600_000 + dias * 86_400_000);
  return d.toISOString().slice(0, 10);
}

describe('Fallecimiento.registrar (dominio)', () => {
  const contexto = {
    fechaNacimiento: '2024-03-10' as string | null,
    hoy: '2026-12-05',
    registradoPor: 'u-1',
    registradoEn: new Date('2026-12-05T14:00:00Z'),
  };

  it('FR-001: guarda la fecha, la causa (recortada) y quién y cuándo lo registró (FR-004)', () => {
    const f = Fallecimiento.registrar({ fecha: '2026-12-04', causa: '  Vejez  ' }, contexto);
    expect(f).toMatchObject({
      fecha: '2026-12-04',
      causa: 'Vejez',
      registradoPor: 'u-1',
      registradoEn: contexto.registradoEn,
    });
  });

  it('la causa es opcional: ausente, nula o en blanco queda nula', () => {
    for (const causa of [undefined, null, '', '   ']) {
      expect(Fallecimiento.registrar({ fecha: '2026-12-04', causa }, contexto).causa).toBeNull();
    }
  });

  it('Fecha imposible: antes del nacimiento se rechaza con el mensaje de la spec', () => {
    const intento = () => Fallecimiento.registrar({ fecha: '2023-12-31' }, contexto);
    expect(intento).toThrow(FechaFallecimientoInvalidaError);
    expect(intento).toThrow('La fecha debe estar entre el nacimiento y hoy.');
  });

  it('Fecha imposible: una fecha futura también se rechaza', () => {
    expect(() => Fallecimiento.registrar({ fecha: '2026-12-06' }, contexto)).toThrow(
      FechaFallecimientoInvalidaError,
    );
  });

  it('los extremos valen: el día del nacimiento y hoy', () => {
    expect(Fallecimiento.registrar({ fecha: '2024-03-10' }, contexto).fecha).toBe('2024-03-10');
    expect(Fallecimiento.registrar({ fecha: '2026-12-05' }, contexto).fecha).toBe('2026-12-05');
  });

  it('sin fecha de nacimiento solo se exige que no sea futura', () => {
    const sinNacimiento = { ...contexto, fechaNacimiento: null };
    expect(Fallecimiento.registrar({ fecha: '1999-01-01' }, sinNacimiento).fecha).toBe(
      '1999-01-01',
    );
    expect(() => Fallecimiento.registrar({ fecha: '2026-12-06' }, sinNacimiento)).toThrow(
      FechaFallecimientoInvalidaError,
    );
  });

  it('una fecha ausente, mal formada o irreal es DATOS_INVALIDOS con el campo; la causa pasa de 500 caracteres', () => {
    for (const fecha of [undefined, null, '', '05/12/2026', '2026-02-30', 20261204]) {
      expect(() => Fallecimiento.registrar({ fecha }, contexto)).toThrow(DatosInvalidosError);
    }
    try {
      Fallecimiento.registrar({ fecha: 'x', causa: 'a'.repeat(501) }, contexto);
      throw new Error('debía fallar');
    } catch (error) {
      expect((error as DatosInvalidosError).detalles?.map((d) => d.campo)).toEqual([
        'fecha',
        'causa',
      ]);
    }
    expect(
      Fallecimiento.registrar({ fecha: '2026-12-04', causa: 'a'.repeat(500) }, contexto).causa,
    ).toHaveLength(500);
    expect(() => Fallecimiento.registrar({ fecha: '2026-12-04', causa: 12 }, contexto)).toThrow(
      DatosInvalidosError,
    );
  });
});

describe('Mascota.registrarFallecimiento (dominio)', () => {
  const ahora = new Date('2026-12-05T14:00:00Z');

  it('pasa a FALLECIDA con su fallecimiento y no cambia nada más de la ficha', () => {
    const activa = unaMascota({ fechaNacimiento: '2024-03-10' });
    const fallecida = activa.registrarFallecimiento(
      { fecha: '2026-12-04' },
      'u-9',
      '2026-12-05',
      ahora,
    );
    expect(fallecida.estado).toBe('FALLECIDA');
    expect(fallecida.fallecida).toBe(true);
    expect(fallecida.fallecimiento).toMatchObject({ fecha: '2026-12-04', registradoPor: 'u-9' });
    expect(fallecida.actualizadoEn).toBe(ahora);
    expect({ ...fallecida, estado: 1, fallecimiento: 1, actualizadoEn: 1 }).toEqual({
      ...activa,
      estado: 1,
      fallecimiento: 1,
      actualizadoEn: 1,
    });
    expect(activa.estado).toBe('ACTIVA');
    expect(activa.fallecimiento).toBeNull();
  });

  it('BR-001: una fallecida no se vuelve a registrar, ni editar ni transferir (no hay deshacer)', () => {
    const fallecida = unaMascota().registrarFallecimiento(
      { fecha: '2026-12-04' },
      'u-1',
      '2026-12-05',
      ahora,
    );
    expect(() =>
      fallecida.registrarFallecimiento({ fecha: '2026-12-04' }, 'u-1', '2026-12-05', ahora),
    ).toThrow(MascotaFallecidaError);
    expect(() => fallecida.conTutor('t-2', ahora)).toThrow(MascotaFallecidaError);
  });
});

describe('RegistrarFallecimientoService', () => {
  it('Registro: queda FALLECIDA, responde { mascotaId, estado, version } y publica un solo MASCOTA_INACTIVADA', async () => {
    const { servicio, mascotas, eventos } = crear();
    const ayer = diaRelativo(-1);
    const res = await servicio.registrarFallecimiento(actor(), 'm-1', {
      fecha: ayer,
      causa: 'Insuficiencia renal',
      version: 1,
    });
    expect(res).toEqual({ mascotaId: 'm-1', estado: 'FALLECIDA', version: 2 });
    const guardada = mascotas.mascotas.get('m-1')!;
    expect(guardada.estado).toBe('FALLECIDA');
    expect(guardada.fallecimiento).toMatchObject({
      fecha: ayer,
      causa: 'Insuficiencia renal',
      registradoPor: 'u-1',
    });
    expect(guardada.fallecimiento!.registradoEn).toBeInstanceOf(Date);
    expect(mascotas.auditoria.get('m-1')!.actualizadoPor).toBe('u-1');
    expect(eventos.publicados).toHaveLength(1);
    expect(eventos.publicados[0].datos).toMatchObject({
      mascotaId: 'm-1',
      nombre: 'Luna',
      motivo: 'FALLECIMIENTO',
      fecha: ayer,
    });
    expect(eventos.publicados[0].datos.registradaEn).toMatch(/-05:00$/);
  });

  it('FR-004: el responsable es el usuario del token y el instante del registro es el del aviso', async () => {
    const { servicio, mascotas, eventos } = crear();
    await servicio.registrarFallecimiento(
      actor({ usuarioId: 'vet-7', roles: ['VETERINARIO'] }),
      'm-1',
      {
        fecha: diaRelativo(0),
        version: 1,
      },
    );
    const f = mascotas.mascotas.get('m-1')!.fallecimiento!;
    expect(f.registradoPor).toBe('vet-7');
    expect(f.registradoEn).toEqual(eventos.publicados[0].ocurridoEn);
  });

  it('Fecha imposible: se rechaza con FECHA_FALLECIMIENTO_INVALIDA y no cambia nada ni publica', async () => {
    const { servicio, mascotas, eventos } = crear();
    await expect(
      servicio.registrarFallecimiento(actor(), 'm-1', { fecha: '2023-06-01', version: 1 }),
    ).rejects.toBeInstanceOf(FechaFallecimientoInvalidaError);
    await expect(
      servicio.registrarFallecimiento(actor(), 'm-1', { fecha: diaRelativo(2), version: 1 }),
    ).rejects.toBeInstanceOf(FechaFallecimientoInvalidaError);
    expect(mascotas.mascotas.get('m-1')!.estado).toBe('ACTIVA');
    expect(eventos.publicados).toEqual([]);
  });

  it('Doble registro: se rechaza con MASCOTA_FALLECIDA y NO se publica otro aviso (SC-001)', async () => {
    const { servicio, mascotas, eventos } = crear();
    await servicio.registrarFallecimiento(actor(), 'm-1', { fecha: diaRelativo(-1), version: 1 });
    const despues = mascotas.mascotas.get('m-1')!;
    await expect(
      servicio.registrarFallecimiento(actor(), 'm-1', { fecha: diaRelativo(0), version: 2 }),
    ).rejects.toBeInstanceOf(MascotaFallecidaError);
    // Con una versión vieja también gana MASCOTA_FALLECIDA: no se invita a reintentar.
    await expect(
      servicio.registrarFallecimiento(actor(), 'm-1', { fecha: diaRelativo(0), version: 1 }),
    ).rejects.toBeInstanceOf(MascotaFallecidaError);
    expect(eventos.publicados).toHaveLength(1);
    expect(mascotas.mascotas.get('m-1')).toBe(despues);
  });

  it('una mascota de otra clínica o inexistente es MASCOTA_NO_ENCONTRADA', async () => {
    const { servicio, eventos } = crear();
    for (const id of ['m-otra', 'm-no-existe']) {
      await expect(
        servicio.registrarFallecimiento(actor(), id, { fecha: diaRelativo(-1), version: 1 }),
      ).rejects.toBeInstanceOf(MascotaNoEncontradaError);
    }
    expect(eventos.publicados).toEqual([]);
  });

  it('una versión vieja es VERSION_EN_CONFLICTO (también si otra persona se adelanta en el guardado)', async () => {
    const { servicio, mascotas, eventos } = crear();
    await expect(
      servicio.registrarFallecimiento(actor(), 'm-1', { fecha: diaRelativo(-1), version: 7 }),
    ).rejects.toBeInstanceOf(VersionEnConflictoError);
    mascotas.conflictosPendientes = 1;
    await expect(
      servicio.registrarFallecimiento(actor(), 'm-1', { fecha: diaRelativo(-1), version: 1 }),
    ).rejects.toBeInstanceOf(VersionEnConflictoError);
    expect(mascotas.mascotas.get('m-1')!.estado).toBe('ACTIVA');
    expect(eventos.publicados).toEqual([]);
  });

  it('NFR-001 atomicidad: si el aviso no se puede escribir, la mascota sigue ACTIVA', async () => {
    const { servicio, mascotas, eventos } = crear();
    eventos.falla = new Error('outbox caído');
    await expect(
      servicio.registrarFallecimiento(actor(), 'm-1', { fecha: diaRelativo(-1), version: 1 }),
    ).rejects.toThrow('outbox caído');
    expect(mascotas.mascotas.get('m-1')!.estado).toBe('ACTIVA');
    expect(mascotas.mascotas.get('m-1')!.fallecimiento).toBeNull();
    expect(eventos.publicados).toEqual([]);
  });

  it('un token sin clínica (superadministrador) es PROHIBIDO', async () => {
    const { servicio } = crear();
    await expect(
      servicio.registrarFallecimiento(actor({ clinicaId: null }), 'm-1', {
        fecha: diaRelativo(-1),
        version: 1,
      }),
    ).rejects.toBeInstanceOf(ProhibidoError);
  });

  it('la fecha «hoy» y el límite son los de la zona de la clínica, no los de UTC', async () => {
    // Reloj fijo: 2026-06-15 15:00 UTC = 10:00 del 15 en Bogotá y 03:00 del 16 en Auckland.
    const { servicio, mascotas } = crear(() => new Date('2026-06-15T15:00:00Z'));
    // El 16 todavía es futuro en Bogotá...
    await expect(
      servicio.registrarFallecimiento(actor(), 'm-1', { fecha: '2026-06-16', version: 1 }),
    ).rejects.toBeInstanceOf(FechaFallecimientoInvalidaError);
    // ...pero ya es «hoy» para una clínica en Auckland.
    await servicio.registrarFallecimiento(actor({ zonaHoraria: 'Pacific/Auckland' }), 'm-1', {
      fecha: '2026-06-16',
      version: 1,
    });
    expect(mascotas.mascotas.get('m-1')!.estado).toBe('FALLECIDA');
  });
});
