// Feature M3-005
import { randomUUID } from 'node:crypto';
import { LiquidarEstanciaHospitalariaService } from '../../../src/application/services/cargos/liquidar-estancia-hospitalaria.service';
import { leerAlta } from '../../../src/infrastructure/adapters/in/messaging/cargos/leer-alta';
import { PrismaEstanciaRepository } from '../../../src/infrastructure/adapters/out/persistence/cargos/prisma-estancia.repository';
import { avisoAlta, prepararAlta, trasladar } from '../../support/alta-registrada';
import { crearClienteSqlFalso } from '../../support/sql-falso';

type Aviso = ReturnType<typeof avisoAlta>;
function noches(n: number) {
  const [primera] = avisoAlta().datos.noches;
  return Array.from({ length: n }, (_, i) => ({
    ...primera,
    fecha: new Date(Date.UTC(2024, 0, i + 1)).toISOString().slice(0, 10),
  }));
}

const invalidos: [string, (a: Aviso) => void][] = [
  ['origen', (a) => (a.moduloOrigen = 'PACIENTES')],
  ['versión', (a) => (a.version = 2)],
  ['tipo de evento', (a) => (a.tipoEvento = 'OTRO')],
  ['zona', (a) => (a.zonaHoraria = '+02:00')],
  ['clínica', (a) => (a.clinicaId = 'x')],
  ['correlación', (a) => (a.correlacionId = 'x')],
  ['hospitalización', (a) => (a.datos.hospitalizacionId = 'x')],
  ['sede', (a) => (a.datos.sedeId = 'x')],
  ['tutor', (a) => (a.datos.tutor.tutorId = 'x')],
  ['mascota', (a) => (a.datos.mascota.mascotaId = 'x')],
  ['tramo', (a) => (a.datos.noches[0].tramoId = 'x')],
  ['jaula', (a) => (a.datos.noches[0].jaulaId = 'x')],
  ['ingreso sin offset', (a) => (a.datos.ingresoEn = '2026-12-02T00:20:00')],
  ['alta sin offset', (a) => (a.datos.altaEn = '2026-12-04T11:00:00')],
  ['alta anterior por desplazamiento', (a) => (a.datos.altaEn = '2026-12-02T01:00:00+02:00')],
  ['motivo', (a) => (a.datos.motivoAlta = 'OTRO')],
  ['documento', (a) => (a.datos.tutor.tipoDocumento = 'TI')],
  ['área', (a) => a.datos.noches.forEach((n) => (n.area = 'OTRA'))],
  ['impuesto', (a) => a.datos.noches.forEach((n) => (n.categoriaImpuesto = 'OTRO'))],
  ['sin noches', (a) => (a.datos.noches = [])],
  ['más de mil', (a) => (a.datos.noches = noches(1001))],
  ['no arreglo', (a) => Object.assign(a.datos, { noches: {} })],
  ['noche nula', (a) => Object.assign(a.datos, { noches: [null] })],
  ['fecha imposible', (a) => (a.datos.noches[0].fecha = '2026-02-29')],
  ['formato de fecha', (a) => (a.datos.noches[0].fecha = '2026-1-2')],
  [
    'fecha repetida entre tramos',
    (a) => {
      trasladar(a);
      a.datos.noches[1].fecha = a.datos.noches[0].fecha;
    },
  ],
  ['jaula distinta', (a) => (a.datos.noches[1].jaulaId = randomUUID())],
  ['código distinto', (a) => (a.datos.noches[1].jaulaCodigo = 'G-04')],
  ['área distinta', (a) => (a.datos.noches[1].area = 'UCI')],
  ['tarifas distintas', (a) => (a.datos.noches[1].tarifaNoche = '80000.01')],
  ['impuesto distinto', (a) => (a.datos.noches[1].categoriaImpuesto = 'EXENTO')],
  ['total desbordado', (a) => a.datos.noches.forEach((n) => (n.tarifaNoche = '5000000000.00'))],
];
for (const valor of ['  ', 'A\0B'])
  invalidos.push(
    ['nombre del tutor ' + JSON.stringify(valor), (a) => (a.datos.tutor.nombre = valor)],
    [
      'número de documento ' + JSON.stringify(valor),
      (a) => (a.datos.tutor.numeroDocumento = valor),
    ],
    ['nombre de mascota ' + JSON.stringify(valor), (a) => (a.datos.mascota.nombre = valor)],
    [
      'código de jaula ' + JSON.stringify(valor),
      (a) => a.datos.noches.forEach((n) => (n.jaulaCodigo = valor)),
    ],
  );
for (const tarifaNoche of ['-0.01', '0.001', '10000000000', '1e3', '', 80000, null])
  invalidos.push([
    'tarifa ' + JSON.stringify(tarifaNoche),
    (a) => Object.assign(a.datos, { noches: [{ ...a.datos.noches[0], tarifaNoche }] }),
  ]);

it.each(invalidos)('RECHAZADO sin escribir por %s', async (_, alterar) => {
  const a = avisoAlta();
  alterar(a);
  const t = prepararAlta();
  const canal = await t.enviar(a);
  expect(t.eventos.estadoDe(a.eventoId)).toBe('RECHAZADO');
  expect(canal.publicaciones).toMatchObject([{ routingKey: 'facturacion.alta-registrada.dlq' }]);
  expect(t.estancia).not.toHaveBeenCalled();
  expect(t.cargos).not.toHaveBeenCalled();
});

it('Estancia con un cargo por tramo sin recargo, en la transacción del inbox', async () => {
  const a = avisoAlta();
  const { datos: d } = a;
  d.noches[1].tarifaNoche = '80000';
  const t = prepararAlta();
  await t.enviar(a);
  const tx = t.reclamar.mock.calls[0][2];
  expect(tx).toBeDefined();
  expect(t.estancia.mock.calls[0][1]).toBe(tx);
  expect(t.cargos.mock.calls[0][1]).toBe(tx);
  expect(t.estancia.mock.invocationCallOrder[0]).toBeLessThan(t.cargos.mock.invocationCallOrder[0]);
  const comun = {
    clinicaId: a.clinicaId,
    hospitalizacionId: d.hospitalizacionId,
    sedeId: d.sedeId,
  };
  expect(t.estancia.mock.calls[0][0]).toEqual({
    ...comun,
    tutor: d.tutor,
    mascota: d.mascota,
    ingresoEn: new Date(d.ingresoEn),
    altaEn: new Date(d.altaEn),
    motivoAlta: d.motivoAlta,
    noches: 2,
  });
  expect(t.cargos.mock.calls[0][0]).toEqual([
    {
      ...comun,
      tipo: 'ESTANCIA',
      origen: 'ESTANCIA',
      origenId: d.hospitalizacionId,
      origenLinea: d.noches[0].tramoId,
      tutorId: d.tutor.tutorId,
      tutorNombre: 'Ana Pérez',
      tutorTipoDocumento: 'CC',
      tutorNumeroDocumento: '1082345678',
      mascotaId: d.mascota.mascotaId,
      mascotaNombre: 'Luna',
      codigo: 'G-03',
      descripcion: 'Estancia en G-03 (General)',
      cantidad: '2',
      precioUnitario: '80000.00',
      categoriaImpuesto: 'GENERAL',
      categoriaServicio: null,
      recargoTipo: null,
      recargoPorcentaje: null,
      recargoValor: null,
      fechaServicio: new Date(d.altaEn),
      estado: 'PENDIENTE',
    },
  ]);
});

it('Con traslado agrupa por primera noche aunque lleguen desordenadas', async () => {
  const a = avisoAlta();
  trasladar(a);
  const [general, uci] = a.datos.noches;
  a.datos.noches = [uci, { ...general, fecha: '2026-12-01' }, general];
  const t = prepararAlta();
  await t.enviar(a);
  expect(t.cargos.mock.calls[0][0]).toMatchObject([
    { origenLinea: general.tramoId, cantidad: '2', precioUnitario: '80000.00' },
    {
      origenLinea: uci.tramoId,
      cantidad: '1',
      precioUnitario: '150000.00',
      descripcion: 'Estancia en UCI-01 (UCI)',
      categoriaImpuesto: 'REDUCIDA',
    },
  ]);
});

it.each([
  ['MEJORIA', 'CC', 'GENERAL'],
  ['REMISION', 'NIT', 'REDUCIDA'],
  ['FALLECIMIENTO', 'PASAPORTE', 'EXENTO'],
  ['VOLUNTARIA', 'CE', 'EXCLUIDO'],
  ['VOLUNTARIA', 'PPT', 'GENERAL'],
])(
  'acepta %s, %s y %s con una noche al máximo y alta simultánea',
  async (motivoAlta, tipoDocumento, categoriaImpuesto) => {
    const a = avisoAlta();
    a.datos.altaEn = a.datos.ingresoEn;
    a.datos.motivoAlta = motivoAlta;
    a.datos.tutor.tipoDocumento = tipoDocumento;
    a.datos.noches = [
      {
        ...a.datos.noches[0],
        tarifaNoche: '9999999999.99',
        area: 'AISLAMIENTO',
        categoriaImpuesto,
      },
    ];
    const t = prepararAlta();
    await t.enviar(a);
    expect(t.cargos.mock.calls[0][0]).toMatchObject([
      { cantidad: '1', descripcion: 'Estancia en G-03 (Aislamiento)', categoriaImpuesto },
    ]);
  },
);
it('acepta mil noches a tarifa cero', async () => {
  const a = avisoAlta();
  a.datos.noches = noches(1000).map((n) => ({ ...n, tarifaNoche: '0' }));
  const t = prepararAlta();
  await t.enviar(a);
  expect(t.cargos.mock.calls[0][0]).toMatchObject([{ cantidad: '1000', precioUnitario: '0.00' }]);
});
it('Reenvío con el mismo y otro eventoId conserva la primera alta', async () => {
  const a = avisoAlta();
  const t = prepararAlta();
  await t.enviar(a);
  await t.enviar(a);
  t.estancia.mockResolvedValueOnce(false);
  trasladar(a);
  a.eventoId = randomUUID();
  await t.enviar(a);
  expect(t.estancia).toHaveBeenCalledTimes(2);
  expect(t.cargos).toHaveBeenCalledTimes(1);
  expect(t.eventos.estadoDe(a.eventoId)).toBe('PROCESADO');
});
it('revierte el inbox al fallar el lote y reintenta a los 30 segundos', async () => {
  const t = prepararAlta();
  t.cargos.mockRejectedValueOnce(new Error('conexión interrumpida'));
  const a = avisoAlta();
  const canal = await t.enviar(a);
  expect(t.eventos.estadoDe(a.eventoId)).toBeUndefined();
  expect(canal.publicaciones).toMatchObject([
    { routingKey: 'facturacion.alta-registrada.retry.30s' },
  ]);
});
it('el INSERT de estancia solo habilita el lote si devuelve la clave', async () => {
  const alta = leerAlta(avisoAlta());
  const { tx, llamadas } = crearClienteSqlFalso({
    queryRaw: [[{ hospitalizacion_id: alta.hospitalizacionId }], []],
  });
  const insertar = jest.fn();
  const servicio = new LiquidarEstanciaHospitalariaService(new PrismaEstanciaRepository(), {
    insertar,
  });
  await servicio.liquidar(alta, tx);
  await servicio.liquidar(alta, tx);
  expect(insertar).toHaveBeenCalledTimes(1);
  expect(llamadas).toHaveLength(2);
  for (const llamada of llamadas) {
    expect(llamada.sql).toContain(
      'ON CONFLICT (clinica_id, hospitalizacion_id) DO NOTHING RETURNING hospitalizacion_id',
    );
    expect(llamada.valores).toEqual([
      alta.clinicaId,
      alta.hospitalizacionId,
      alta.sedeId,
      alta.tutor.tutorId,
      alta.mascota.mascotaId,
      alta.mascota.nombre,
      alta.ingresoEn,
      alta.altaEn,
      alta.motivoAlta,
      2,
    ]);
  }
});
it('liquidada usa el cliente recibido y ambas claves para distinguir presencia y ausencia', async () => {
  const { tx, llamadas } = crearClienteSqlFalso({ queryRaw: [[], [{}]] });
  const acceso = new PrismaEstanciaRepository();
  const {
    clinicaId,
    datos: { hospitalizacionId },
  } = avisoAlta();
  expect(await acceso.liquidada(clinicaId, hospitalizacionId, tx)).toBe(false);
  expect(await acceso.liquidada(clinicaId, hospitalizacionId, tx)).toBe(true);
  for (const llamada of llamadas) {
    expect(llamada.sql).toContain(
      'FROM estancia WHERE clinica_id = ?::uuid AND hospitalizacion_id = ?::uuid',
    );
    expect(llamada.valores).toEqual([clinicaId, hospitalizacionId]);
  }
});
