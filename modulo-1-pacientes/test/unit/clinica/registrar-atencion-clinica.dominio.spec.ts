// Feature M1-009
// Dominio de la atención clínica sin Nest ni base: validación de inicio, borrador, finalización,
// examen físico (rangos), líneas congeladas, peso de la mascota y registro neutro de extensiones.
import { AtencionNoEditableError } from '../../../src/domain/errors/atencion-no-editable.error';
import { NoEsAutorError } from '../../../src/domain/errors/no-es-autor.error';
import { TipoAtencionInvalidoError } from '../../../src/domain/errors/tipo-atencion-invalido.error';
import { Atencion, type NuevaAtencion } from '../../../src/domain/model/clinica/atencion';
import { ExamenFisico } from '../../../src/domain/model/clinica/examen-fisico';
import { ExtensionesFinalizacionAtencionRegistro } from '../../../src/infrastructure/adapters/out/clinica/extensiones-finalizacion-atencion.registro';
import { unaLineaDeInsumo, unaLineaDeServicio } from '../../support/lineas-ejemplo';
import { unaMascota } from '../../support/mascota-ejemplo';

const AHORA = new Date('2026-12-02T03:55:00Z');
const nueva = (cambios: Partial<NuevaAtencion> = {}): NuevaAtencion => ({
  id: 'a-1',
  clinicaId: 'c-1',
  sedeId: 's-1',
  mascotaId: 'm-1',
  tutorId: 't-1',
  tipo: 'CONSULTA',
  veterinarioId: 'u-1',
  veterinarioNombre: 'Dra. Laura Gómez',
  ...cambios,
});

describe('Atencion', () => {
  it('se inicia en borrador, versión 1, sin finalizar', () => {
    const a = Atencion.iniciar(nueva({ motivo: 'Vómito', citaId: null }), AHORA);
    expect(a).toMatchObject({
      estado: 'BORRADOR',
      version: 1,
      finalizadaEn: null,
      motivo: 'Vómito',
    });
    expect(a.iniciadaEn).toEqual(AHORA);
  });

  it('una evolución exige hospitalización y las demás no la admiten', () => {
    expect(() => Atencion.iniciar(nueva({ tipo: 'EVOLUCION' }), AHORA)).toThrow(
      TipoAtencionInvalidoError,
    );
    for (const tipo of ['CONSULTA', 'CONTROL', 'VACUNACION', 'URGENCIA'])
      expect(() =>
        Atencion.iniciar(
          nueva({ tipo, hospitalizacionId: 'd4e5f6a7-b8c9-4dae-9f20-3b4c5d6e7f80' }),
          AHORA,
        ),
      ).toThrow(TipoAtencionInvalidoError);
    expect(
      Atencion.iniciar(
        nueva({ tipo: 'EVOLUCION', hospitalizacionId: 'd4e5f6a7-b8c9-4dae-9f20-3b4c5d6e7f80' }),
        AHORA,
      ).hospitalizacionId,
    ).toBe('d4e5f6a7-b8c9-4dae-9f20-3b4c5d6e7f80');
  });

  it('un tipo desconocido y los textos de más de 5000 caracteres se rechazan', () => {
    expect(() => Atencion.iniciar(nueva({ tipo: 'CIRUGIA' }), AHORA)).toThrow();
    expect(() => Atencion.iniciar(nueva({ motivo: 'x'.repeat(5001) }), AHORA)).toThrow();
  });

  it('el borrador se reemplaza completo (lo ausente se borra) y no muta el original', () => {
    const a = Atencion.iniciar(nueva({ motivo: 'Vómito' }), AHORA);
    const b = a.conBorrador({ anamnesis: 'Come bien' });
    expect(b).toMatchObject({ motivo: null, anamnesis: 'Come bien' });
    expect(a.motivo).toBe('Vómito');
  });

  it('finalizar fija la hora y cambia el estado; después no es editable y el autor se comprueba', () => {
    const a = Atencion.iniciar(nueva(), AHORA);
    const f = a.finalizar(new Date('2026-12-02T04:40:00Z'));
    expect(f).toMatchObject({
      estado: 'FINALIZADA',
      finalizadaEn: new Date('2026-12-02T04:40:00Z'),
    });
    expect(a.estado).toBe('BORRADOR');
    expect(() => f.exigirBorrador()).toThrow(AtencionNoEditableError);
    expect(() => f.conBorrador({})).toThrow(AtencionNoEditableError);
    expect(() => f.finalizar(AHORA)).toThrow(AtencionNoEditableError);
    expect(() => a.exigirAutor('u-2')).toThrow(NoEsAutorError);
    expect(() => a.exigirAutor('u-1')).not.toThrow();
  });
});

describe('ExamenFisico', () => {
  it('un examen vacío es nulo y los valores válidos se normalizan', () => {
    expect(ExamenFisico.desde({})).toBeNull();
    expect(ExamenFisico.desde(null)).toBeNull();
    expect(ExamenFisico.desde({ pesoKg: '12.4', temperaturaC: '38.5' })!.datos()).toMatchObject({
      pesoKg: '12.40',
      temperaturaC: '38.5',
    });
  });

  it.each([
    [{ pesoKg: '0' }],
    [{ pesoKg: '1000' }],
    [{ temperaturaC: '29.9' }],
    [{ temperaturaC: '45.1' }],
    [{ frecuenciaCardiaca: 19 }],
    [{ frecuenciaCardiaca: 301 }],
    [{ frecuenciaRespiratoria: 4 }],
    [{ frecuenciaRespiratoria: 151 }],
    [{ condicionCorporal: 0 }],
    [{ condicionCorporal: 10 }],
    [{ hidratacionPct: 101 }],
    [{ mucosas: 'x'.repeat(201) }],
    [{ otro: 1 }],
  ])('rechaza %j', (entrada) => {
    expect(() => ExamenFisico.desde(entrada)).toThrow();
  });

  it.each([
    [{ pesoKg: '0.01' }],
    [{ pesoKg: '999.99' }],
    [{ temperaturaC: '30' }],
    [{ temperaturaC: '45' }],
    [{ frecuenciaCardiaca: 20 }],
    [{ frecuenciaCardiaca: 300 }],
    [{ frecuenciaRespiratoria: 5 }],
    [{ frecuenciaRespiratoria: 150 }],
    [{ condicionCorporal: 1 }],
    [{ condicionCorporal: 9 }],
  ])('acepta el extremo %j', (entrada) => {
    expect(ExamenFisico.desde(entrada)).not.toBeNull();
  });
});

describe('líneas y mascota', () => {
  it('congelar el precio devuelve otra línea con el precio y no toca la original', () => {
    const l = unaLineaDeServicio();
    const c = l.conPrecioCongelado('95000.00');
    expect(c.precioBase).toBe('95000.00');
    expect(l.precioBase).toBeNull();
  });

  it('la cantidad de un insumo viaja como texto sin ceros sobrantes', () => {
    expect(unaLineaDeInsumo({ cantidad: '1.00' }).cantidadParaEvento).toBe('1');
    expect(unaLineaDeInsumo({ cantidad: '1.50' }).cantidadParaEvento).toBe('1.5');
  });

  it('conPeso cambia el peso (2 decimales) aun con la mascota fallecida', () => {
    const m = unaMascota({ estado: 'FALLECIDA' }).conPeso('12.4', AHORA);
    expect(m.pesoKg).toBe('12.40');
    expect(m.estado).toBe('FALLECIDA');
  });
});

describe('registro neutro de extensiones', () => {
  it('arranca vacío y guarda reglas y efectos en el orden en que se registran', () => {
    const r = new ExtensionesFinalizacionAtencionRegistro();
    expect(r.reglas()).toEqual([]);
    expect(r.efectos()).toEqual([]);
    const a = { verificar: async () => undefined };
    const b = { verificar: async () => undefined };
    r.registrarRegla(a);
    r.registrarRegla(b);
    expect(r.reglas()).toEqual([a, b]);
    const e = { aplicar: async () => undefined };
    r.registrarEfecto(e);
    expect(r.efectos()).toEqual([e]);
  });
});
