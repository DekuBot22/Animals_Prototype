// Feature M1-004
// Dominio de mascotas: validaciones de FR-003, alertas de FR-004, estado fallecida de FR-005,
// cambio de tutor de FR-006 y el cálculo de la edad (caso límite). Sin Nest ni Prisma.
import { DatosInvalidosError } from '../../../src/domain/errors/error-dominio';
import { MascotaFallecidaError } from '../../../src/domain/errors/mascota-fallecida.error';
import { calcularEdad, Mascota } from '../../../src/domain/model/registro/mascota';
import { HistorialTutor } from '../../../src/domain/model/registro/historial-tutor';
import { unaMascota } from '../../support/mascota-ejemplo';

const HOY = '2026-12-03';
const AHORA = new Date('2026-12-03T15:00:00Z');

const nueva = (cambios: Record<string, unknown> = {}) => ({
  id: 'm-1',
  clinicaId: 'c-1',
  tutorId: 't-1',
  numeroHistoria: 'HC-000124',
  nombre: 'Luna',
  especieId: 'e-1',
  sexo: 'HEMBRA',
  esterilizado: false,
  tamano: 'MEDIANO',
  pesoKg: '12',
  ...cambios,
});
const datos = (cambios: Record<string, unknown> = {}) => {
  const { id: _id, clinicaId: _c, tutorId: _t, numeroHistoria: _n, ...resto } = nueva(cambios);
  return resto;
};
const problemasDe = (accion: () => unknown): Array<{ campo: string; problema: string }> => {
  try {
    accion();
  } catch (error) {
    expect(error).toBeInstanceOf(DatosInvalidosError);
    return (error as DatosInvalidosError).detalles ?? [];
  }
  throw new Error('No lanzó DATOS_INVALIDOS');
};
const camposMalos = (cambios: Record<string, unknown>) =>
  problemasDe(() => Mascota.crear(nueva(cambios), HOY, AHORA)).map((p) => p.campo);

describe('Mascota.crear (Registro)', () => {
  it('Registro: queda ACTIVA, versión 1, con el número de historia dado y el peso con 2 decimales', () => {
    const m = Mascota.crear(nueva(), HOY, AHORA);
    expect(m).toMatchObject({
      id: 'm-1',
      tutorId: 't-1',
      numeroHistoria: 'HC-000124',
      nombre: 'Luna',
      sexo: 'HEMBRA',
      tamano: 'MEDIANO',
      pesoKg: '12.00',
      estado: 'ACTIVA',
      version: 1,
      razaId: null,
      microchip: null,
      fechaNacimiento: null,
      fechaNacimientoEstimada: false,
    });
    expect(m.fallecida).toBe(false);
  });

  it('recorta los textos y trata el texto vacío como ausente', () => {
    const m = Mascota.crear(
      nueva({ nombre: '  Luna  ', color: '  ', alergias: ' Penicilina ', razaId: '' }),
      HOY,
      AHORA,
    );
    expect(m.nombre).toBe('Luna');
    expect(m.color).toBeNull();
    expect(m.alergias).toBe('Penicilina');
    expect(m.razaId).toBeNull();
  });

  it('FR-003: reúne todos los problemas de datos en un solo DATOS_INVALIDOS', () => {
    const campos = camposMalos({
      nombre: ' ',
      sexo: 'X',
      tamano: 'ENORME',
      esterilizado: 'si',
      microchip: '123',
      pesoKg: '0',
      fechaNacimiento: '2026-12-04',
    });
    expect(campos.sort()).toEqual(
      ['esterilizado', 'fechaNacimiento', 'microchip', 'nombre', 'pesoKg', 'sexo', 'tamano'].sort(),
    );
  });

  it('FR-003: el microchip son exactamente 15 dígitos', () => {
    expect(Mascota.crear(nueva({ microchip: '985112003456789' }), HOY, AHORA).microchip).toBe(
      '985112003456789',
    );
    for (const malo of [
      '98511200345678',
      '9851120034567890',
      '98511200345678A',
      '985 112003456789',
    ]) {
      expect(camposMalos({ microchip: malo })).toEqual(['microchip']);
    }
  });

  it('FR-003: el peso va de 0,01 a 999,99 kg con hasta 2 decimales y llega como texto', () => {
    for (const bueno of ['0.01', '999.99', '12', '12.5', '0.5']) {
      expect(Mascota.crear(nueva({ pesoKg: bueno }), HOY, AHORA).pesoKg).toMatch(/^\d+\.\d{2}$/);
    }
    for (const malo of ['0', '0.00', '0.001', '1000', '999.995', '-1', 'doce', 12, true]) {
      expect(camposMalos({ pesoKg: malo })).toEqual(['pesoKg']);
    }
    expect(Mascota.crear(nueva({ pesoKg: undefined }), HOY, AHORA).pesoKg).toBeNull();
    expect(Mascota.crear(nueva({ pesoKg: null }), HOY, AHORA).pesoKg).toBeNull();
  });

  it('FR-003: la fecha de nacimiento es una fecha real y no futura (hoy sí vale)', () => {
    expect(Mascota.crear(nueva({ fechaNacimiento: HOY }), HOY, AHORA).fechaNacimiento).toBe(HOY);
    expect(camposMalos({ fechaNacimiento: '2026-12-04' })).toEqual(['fechaNacimiento']);
    expect(camposMalos({ fechaNacimiento: '2026-02-30' })).toEqual(['fechaNacimiento']);
    expect(camposMalos({ fechaNacimiento: '03/12/2026' })).toEqual(['fechaNacimiento']);
    expect(camposMalos({ fechaNacimiento: 20261203 })).toEqual(['fechaNacimiento']);
  });

  it('la marca «estimada» solo cuenta con una fecha de nacimiento', () => {
    expect(
      Mascota.crear(nueva({ fechaNacimientoEstimada: true }), HOY, AHORA).fechaNacimientoEstimada,
    ).toBe(false);
    expect(
      Mascota.crear(
        nueva({ fechaNacimiento: '2024-01-01', fechaNacimientoEstimada: true }),
        HOY,
        AHORA,
      ).fechaNacimientoEstimada,
    ).toBe(true);
    expect(camposMalos({ fechaNacimientoEstimada: 'si' })).toEqual(['fechaNacimientoEstimada']);
  });

  it('los largos máximos se respetan (nombre 100, color 50, alertas 500)', () => {
    expect(camposMalos({ nombre: 'a'.repeat(101) })).toEqual(['nombre']);
    expect(Mascota.crear(nueva({ nombre: 'a'.repeat(100) }), HOY, AHORA).nombre).toHaveLength(100);
    expect(camposMalos({ color: 'a'.repeat(51) })).toEqual(['color']);
    expect(camposMalos({ alergias: 'a'.repeat(501) })).toEqual(['alergias']);
    expect(camposMalos({ condicionesCronicas: 'a'.repeat(501) })).toEqual(['condicionesCronicas']);
    expect(camposMalos({ alertaComportamiento: 'a'.repeat(501) })).toEqual([
      'alertaComportamiento',
    ]);
  });

  it('esterilizado y tamaño son obligatorios; los demás tamaños y sexos válidos se aceptan', () => {
    expect(camposMalos({ esterilizado: undefined })).toEqual(['esterilizado']);
    expect(camposMalos({ tamano: undefined })).toEqual(['tamano']);
    for (const tamano of ['PEQUENO', 'MEDIANO', 'GRANDE', 'GIGANTE', 'NO_APLICA']) {
      expect(Mascota.crear(nueva({ tamano }), HOY, AHORA).tamano).toBe(tamano);
    }
    for (const sexo of ['MACHO', 'HEMBRA', 'DESCONOCIDO']) {
      expect(Mascota.crear(nueva({ sexo }), HOY, AHORA).sexo).toBe(sexo);
    }
  });

  it('validar() lanza lo mismo que crear() sin crear nada', () => {
    expect(() => Mascota.validar(datos(), HOY)).not.toThrow();
    expect(
      problemasDe(() => Mascota.validar(datos({ nombre: '' }), HOY)).map((p) => p.campo),
    ).toEqual(['nombre']);
  });
});

describe('Mascota: alertas (FR-004)', () => {
  it('Alerta visible: cada dato de alerta escrito es una alerta, en este orden', () => {
    const m = unaMascota({
      alergias: 'Penicilina',
      condicionesCronicas: 'Insuficiencia renal',
      alertaComportamiento: 'Muerde',
    });
    expect(m.alertas).toEqual([
      { tipo: 'ALERGIA', descripcion: 'Penicilina' },
      { tipo: 'CONDICION_CRONICA', descripcion: 'Insuficiencia renal' },
      { tipo: 'COMPORTAMIENTO', descripcion: 'Muerde' },
    ]);
  });

  it('sin alertas escritas no hay alertas; borrar el dato quita la alerta', () => {
    expect(unaMascota().alertas).toEqual([]);
    const con = unaMascota().conDatos(datos({ alergias: 'Penicilina' }), HOY, AHORA);
    expect(con.alertas).toEqual([{ tipo: 'ALERGIA', descripcion: 'Penicilina' }]);
    expect(con.conDatos(datos({ alergias: '' }), HOY, AHORA).alertas).toEqual([]);
  });
});

describe('Mascota.conDatos (edición)', () => {
  it('reemplaza los datos, conserva identidad, número de historia, tutor, estado y versión leída', () => {
    const antes = unaMascota({ tutorId: 't-9' });
    const despues = antes.conDatos(datos({ nombre: 'Luna II', pesoKg: '13.5' }), HOY, AHORA);
    expect(despues).toMatchObject({
      id: antes.id,
      clinicaId: antes.clinicaId,
      tutorId: 't-9',
      numeroHistoria: 'HC-000001',
      nombre: 'Luna II',
      pesoKg: '13.50',
      estado: 'ACTIVA',
      version: 1,
    });
    expect(despues.actualizadoEn).toBe(AHORA);
    expect(antes.nombre).toBe('Luna');
  });

  it('un dato opcional ausente se borra (el PUT reemplaza completo)', () => {
    const despues = unaMascota({ color: 'Café' }).conDatos(datos(), HOY, AHORA);
    expect(despues.color).toBeNull();
    expect(despues.microchip).toBeNull();
  });

  it('Mascota fallecida: no se edita (FR-005), ni siquiera con datos inválidos (gana el estado)', () => {
    const fallecida = unaMascota({ estado: 'FALLECIDA' });
    expect(fallecida.fallecida).toBe(true);
    expect(() => fallecida.conDatos(datos(), HOY, AHORA)).toThrow(MascotaFallecidaError);
    expect(() => fallecida.conDatos(datos({ nombre: '' }), HOY, AHORA)).toThrow(
      MascotaFallecidaError,
    );
  });
});

describe('Mascota.conTutor (FR-006, BR-001)', () => {
  it('el mismo animal pasa a otro tutor sin tocar su historia ni sus datos', () => {
    const antes = unaMascota({ alergias: 'Penicilina' });
    const despues = antes.conTutor('t-2', AHORA);
    expect(despues).toMatchObject({
      id: antes.id,
      tutorId: 't-2',
      numeroHistoria: antes.numeroHistoria,
      nombre: antes.nombre,
      alergias: 'Penicilina',
      version: 1,
    });
    expect(antes.tutorId).toBe('t-1');
  });

  it('una fallecida no cambia de tutor', () => {
    expect(() => unaMascota({ estado: 'FALLECIDA' }).conTutor('t-2', AHORA)).toThrow(
      MascotaFallecidaError,
    );
  });
});

describe('edad (caso límite)', () => {
  it('se calcula con años y meses cumplidos', () => {
    expect(calcularEdad('2023-05-14', '2026-12-03')).toEqual({ anios: 3, meses: 6 });
    expect(calcularEdad('2023-05-14', '2026-12-14')).toEqual({ anios: 3, meses: 7 });
    expect(calcularEdad('2023-12-03', '2026-12-03')).toEqual({ anios: 3, meses: 0 });
    expect(calcularEdad('2026-11-20', '2026-12-03')).toEqual({ anios: 0, meses: 0 });
    expect(calcularEdad('2025-12-04', '2026-12-03')).toEqual({ anios: 0, meses: 11 });
    expect(calcularEdad('2026-12-03', '2026-12-03')).toEqual({ anios: 0, meses: 0 });
  });

  it('con fecha estimada la edad es aproximada («aprox.»); sin fecha no hay edad', () => {
    expect(unaMascota({ fechaNacimientoEstimada: true }).edad(HOY)).toEqual({
      anios: 3,
      meses: 6,
      aproximada: true,
    });
    expect(unaMascota().edad(HOY)).toEqual({ anios: 3, meses: 6, aproximada: false });
    expect(unaMascota({ fechaNacimiento: null }).edad(HOY)).toBeNull();
  });
});

describe('HistorialTutor', () => {
  it('guarda quién cambió a la mascota de un tutor a otro y cuándo', () => {
    const h = HistorialTutor.registrar({
      id: 'h-1',
      clinicaId: 'c-1',
      mascotaId: 'm-1',
      tutorAnteriorId: 't-1',
      tutorNuevoId: 't-2',
      cambiadoPor: 'u-1',
      cambiadoEn: AHORA,
    });
    expect(h).toMatchObject({ tutorAnteriorId: 't-1', tutorNuevoId: 't-2', cambiadoPor: 'u-1' });
    expect(h.cambiadoEn).toBe(AHORA);
  });
});
