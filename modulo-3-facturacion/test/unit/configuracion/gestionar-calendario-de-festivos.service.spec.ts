// Feature M3-003
import { GestionarCalendarioDeFestivosService } from '../../../src/application/services/configuracion/gestionar-calendario-de-festivos.service';
import { CalculadoraFestivosColombia } from '../../../src/domain/model/configuracion/calculadora-festivos-colombia';
import { validarFestivo } from '../../../src/domain/model/configuracion/festivo';
import { ContextoPeticionService } from '../../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { conClinica, datosFiscalesEnMemoria, CLINICA_B } from '../../support/configuracion-fiscal';
import { festivosEnMemoria } from '../../support/festivos';
import { CLINICA_A, USUARIO_1 } from '../../support/tokens';

const nombres = [
  'Año Nuevo',
  'Reyes Magos',
  'San José',
  'Jueves Santo',
  'Viernes Santo',
  'Día del Trabajo',
  'Ascensión del Señor',
  'Corpus Christi',
  'Sagrado Corazón',
  'San Pedro y San Pablo',
  'Día de la Independencia',
  'Batalla de Boyacá',
  'Asunción de la Virgen',
  'Día de la Raza',
  'Todos los Santos',
  'Independencia de Cartagena',
  'Inmaculada Concepción',
  'Navidad',
];
it.each([
  [
    2026,
    [
      '2026-01-01',
      '2026-01-12',
      '2026-03-23',
      '2026-04-02',
      '2026-04-03',
      '2026-05-01',
      '2026-05-18',
      '2026-06-08',
      '2026-06-15',
      '2026-06-29',
      '2026-07-20',
      '2026-08-07',
      '2026-08-17',
      '2026-10-12',
      '2026-11-02',
      '2026-11-16',
      '2026-12-08',
      '2026-12-25',
    ],
  ],
  [
    2027,
    [
      '2027-01-01',
      '2027-01-11',
      '2027-03-22',
      '2027-03-25',
      '2027-03-26',
      '2027-05-01',
      '2027-05-10',
      '2027-05-31',
      '2027-06-07',
      '2027-07-05',
      '2027-07-20',
      '2027-08-07',
      '2027-08-16',
      '2027-10-18',
      '2027-11-01',
      '2027-11-15',
      '2027-12-08',
      '2027-12-25',
    ],
  ],
] as const)('NFR-001 y SC-001 calendario oficial de %i', (anio, fechas) => {
  expect(CalculadoraFestivosColombia.calcular(anio)).toEqual(
    fechas.map((fecha, i) => ({ fecha, nombre: nombres[i] })),
  );
});
it.each([
  [2024, '2024-03-31'],
  [2025, '2025-04-20'],
  [2038, '2038-04-25'],
  [2100, '2100-03-28'],
] as const)('Pascua gregoriana de %i', (anio, fecha) => {
  expect(CalculadoraFestivosColombia.pascua(anio)).toBe(fecha);
});
it('Las 18 celebraciones se calculan en cada año permitido, incluso si comparten lunes', () => {
  for (let anio = 2020; anio <= 2100; anio++) {
    const dias = CalculadoraFestivosColombia.calcular(anio);
    expect(dias).toHaveLength(18);
    expect(dias.map((d) => d.nombre).sort()).toEqual([...nombres].sort());
    for (const dia of dias) expect(validarFestivo(dia)).toEqual(dia);
  }
});
it('Acepta límites, bisiesto y 100 caracteres después de recortar', () => {
  const nombre = 'ñ'.repeat(100);
  for (const fecha of ['2020-01-01', '2024-02-29', '2100-12-31']) {
    expect(validarFestivo({ fecha, nombre: ' ' + nombre + ' ' })).toEqual({ fecha, nombre });
  }
});
function preparar() {
  const contexto = new ContextoPeticionService();
  const datos = festivosEnMemoria();
  const { transaccion } = datosFiscalesEnMemoria();
  const servicio = new GestionarCalendarioDeFestivosService(contexto, datos, transaccion);
  return { contexto, datos, servicio, transaccion };
}
it('Años inválidos no consultan ni abren transacciones', async () => {
  const { contexto, datos, servicio, transaccion } = preparar();
  const listar = jest.spyOn(datos, 'listar');
  const ejecutar = jest.spyOn(transaccion, 'ejecutar');
  await conClinica(contexto, async () => {
    for (const anio of [2019, 2101, 2027.5, NaN]) {
      await expect(servicio.listar(anio)).rejects.toMatchObject({ codigo: 'ANIO_INVALIDO' });
      await expect(servicio.cargarColombia(anio)).rejects.toMatchObject({
        codigo: 'ANIO_INVALIDO',
      });
    }
    await expect(servicio.agregar({ fecha: '2100-02-29', nombre: ' ' })).rejects.toMatchObject({
      codigo: 'DATOS_INVALIDOS',
      detalles: [{ campo: 'fecha' }, { campo: 'nombre' }],
    });
  });
  expect(listar).not.toHaveBeenCalled();
  expect(ejecutar).not.toHaveBeenCalled();
});
it('Conserva el manual, transmite clínica y autor y aísla el borrado', async () => {
  const { contexto, datos, servicio } = preparar();
  const cargar = jest.spyOn(datos, 'cargar');
  const manual = await conClinica(contexto, () =>
    servicio.agregar({ fecha: '2027-01-01', nombre: 'Receso' }),
  );
  await conClinica(contexto, async () => {
    expect(await servicio.cargarColombia(2027)).toEqual({ creados: 17, existentes: 1 });
    expect(cargar).toHaveBeenCalledWith(
      { clinicaId: CLINICA_A, usuarioId: USUARIO_1 },
      expect.any(Array),
      expect.anything(),
    );
    expect((await servicio.listar(2027)).items[0]).toEqual(manual);
    await expect(servicio.agregar(manual)).rejects.toMatchObject({ codigo: 'FESTIVO_DUPLICADO' });
  });
  await conClinica(
    contexto,
    async () => {
      expect(await servicio.listar(2027)).toEqual({ items: [] });
      await expect(servicio.quitar(manual.id)).rejects.toMatchObject({
        codigo: 'FESTIVO_NO_ENCONTRADO',
      });
    },
    CLINICA_B,
  );
  await conClinica(contexto, () => servicio.quitar(manual.id));
  expect(await datos.esFestivo(CLINICA_A, manual.fecha)).toBe(false);
});
it('En 2025 dos celebraciones coinciden el 30 de junio y se guarda una fecha', async () => {
  const { contexto, servicio } = preparar();
  await conClinica(contexto, async () => {
    expect(await servicio.cargarColombia(2025)).toEqual({ creados: 17, existentes: 1 });
    expect((await servicio.listar(2025)).items.filter((f) => f.fecha === '2025-06-30')).toEqual([
      expect.objectContaining({ nombre: 'Sagrado Corazón' }),
    ]);
    expect(await servicio.cargarColombia(2025)).toEqual({ creados: 0, existentes: 18 });
  });
});
