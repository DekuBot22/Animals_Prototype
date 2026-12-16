// Feature M3-010
// Feature M3-008
import request from 'supertest';
import { DependenciaNoDisponibleError } from '../../src/domain/errors/error-dominio';
import { relojFijo } from '../support/configuracion-fiscal';
import {
  cargoDe,
  MASCOTA_MAX,
  OTRO_TUTOR_ID,
  prepararAppFacturas,
  productoExcluido,
  SEDE_OTRA,
  TUTOR_ID,
} from '../support/facturar-cuenta';
import { pacientesSimulados, tutor } from '../support/pacientes';
import { CLINICA_A, SEDE_1, USUARIO_1 } from '../support/tokens';

const OTRA_CLINICA = '99999999-9999-4999-8999-999999999999';
const HOSPITALIZACION = '4f8a6c61-0b1d-4b8e-9a4b-6d0c2f7b1a10';
const pacientes = pacientesSimulados();
let t: Awaited<ReturnType<typeof prepararAppFacturas>>;
const http = () => request(t.app.getHttpServer());

beforeAll(async () => {
  t = await prepararAppFacturas({ pacientes, reloj: { ahora: relojFijo } });
  await t.configurarClinica(CLINICA_A);
  await t.iniciar();
}, 60000);
afterAll(async () => {
  await t?.cerrar();
}, 30000);
beforeEach(async () => {
  jest.clearAllMocks();
  pacientes.obtenerTutor.mockResolvedValue(tutor);
  t.almacen.cargos = [];
  t.almacen.facturas = [];
  t.almacen.lineas = [];
  t.almacen.bloqueos = [];
  for (const fila of await t.fiscal.accesoNumeracion.listar(CLINICA_A)) fila.ultimoNumero = 0;
});

const como = (rol = 'CAJERO', sedes = [SEDE_1]) => t.token(CLINICA_A, rol, sedes);
const get = (url: string, rol = 'CAJERO', sede: string | null = SEDE_1) => {
  const llamada = http().get(url).set('Authorization', como(rol));
  return sede ? llamada.set('X-Sede-Id', sede) : llamada;
};
const post = (url: string, cuerpo: unknown, rol = 'CAJERO', sede: string | null = SEDE_1) => {
  const llamada = http().post(url).set('Authorization', como(rol));
  return (sede ? llamada.set('X-Sede-Id', sede) : llamada).send(cuerpo as object);
};
const sembrar = (...cargos: Array<ReturnType<typeof cargoDe>>) =>
  cargos.map((c) => t.almacen.agregarCargo(CLINICA_A, c));
const ids = (...cargos: Array<{ cargoId: string }>) => cargos.map((c) => c.cargoId);
const emitir = (cargoIds: string[], adquiriente?: unknown) =>
  post('/api/facturas', { tutorId: TUTOR_ID, cargoIds, ...(adquiriente ? { adquiriente } : {}) });

describe('POST /api/facturas', () => {
  it('Factura: FE-1, impuesto 11.400, total 89.400, cargos facturados y respuesta en texto decimal', async () => {
    const [consulta, producto] = sembrar(cargoDe(), productoExcluido());
    const { body } = await emitir(ids(consulta, producto)).expect(201);
    expect(body).toEqual({
      facturaId: expect.any(String),
      numero: 'FE-1',
      subtotal: '78000.00',
      totalRecargos: '0.00',
      totalImpuestos: '11400.00',
      total: '89400.00',
      saldo: '89400.00',
      estadoDian: 'NO_APLICA',
    });
    expect(t.almacen.cargo(consulta.cargoId)).toMatchObject({
      estado: 'FACTURADO',
      facturaId: body.facturaId,
    });
    expect(t.almacen.bloqueos).toEqual([{ clinicaId: CLINICA_A, ids: ids(consulta, producto) }]);
  });

  it('M3-009 T008: el adquiriente de la factura sale de M1', async () => {
    const [cargo] = sembrar(cargoDe());
    const { body } = await emitir(ids(cargo)).expect(201);
    expect(pacientes.obtenerTutor).toHaveBeenCalledWith(TUTOR_ID);
    const factura = (await get(`/api/facturas/${body.facturaId}`).expect(200)).body;
    expect(factura.adquiriente).toMatchObject({
      tipo: 'TUTOR',
      tutorId: TUTOR_ID,
      nombre: 'Ana Gómez',
      numeroDocumento: '0010823',
    });
  });

  it('M3-009 T010: con M1 caído sale 424 y no queda factura, consecutivo ni cargo facturado', async () => {
    const [cargo] = sembrar(cargoDe());
    pacientes.obtenerTutor.mockRejectedValueOnce(
      new DependenciaNoDisponibleError('PACIENTES_NO_DISPONIBLE'),
    );
    const { body } = await emitir(ids(cargo)).expect(424);
    expect(body.codigoError).toBe('PACIENTES_NO_DISPONIBLE');
    expect(t.almacen.facturas).toHaveLength(0);
    expect(t.almacen.cargo(cargo.cargoId).estado).toBe('PENDIENTE');
    expect((await emitir(ids(cargo)).expect(201)).body.numero).toBe('FE-1');
  });

  it('CONSUMIDOR_FINAL no llama a M1', async () => {
    const [cargo] = sembrar(cargoDe());
    await emitir(ids(cargo), { tipo: 'CONSUMIDOR_FINAL' }).expect(201);
    expect(pacientes.obtenerTutor).not.toHaveBeenCalled();
  });

  it('OTRO completo se emite sin llamar a M1; incompleto da 409', async () => {
    const [a, b] = sembrar(cargoDe(), cargoDe());
    await emitir(ids(a), {
      tipo: 'OTRO',
      tipoDocumento: 'NIT',
      numeroDocumento: '900123456',
      nombre: 'Empresa SAS',
    }).expect(201);
    expect(pacientes.obtenerTutor).not.toHaveBeenCalled();
    const { body } = await emitir(ids(b), { tipo: 'OTRO', nombre: 'Empresa SAS' }).expect(409);
    expect(body.codigoError).toBe('DATOS_ADQUIRIENTE_INCOMPLETOS');
  });

  it('un adquiriente con tipo desconocido o correo mal formado da 400', async () => {
    const [cargo] = sembrar(cargoDe());
    for (const adquiriente of [
      { tipo: 'EMPRESA' },
      { tipo: 'OTRO', tipoDocumento: 'NIT', numeroDocumento: '1', nombre: 'x', email: 'no' },
      'TUTOR',
    ]) {
      const { body } = await emitir(ids(cargo), adquiriente).expect(400);
      expect(body.codigoError).toBe('DATOS_INVALIDOS');
    }
  });

  it('los errores de negocio usan los códigos y mensajes del plan', async () => {
    const [pendiente, facturado, deOtro, otraSede, hospitalizado] = sembrar(
      cargoDe(),
      cargoDe({ estado: 'FACTURADO' }),
      cargoDe({ tutorId: OTRO_TUTOR_ID }),
      cargoDe({ sedeId: SEDE_OTRA }),
      cargoDe({ hospitalizacionId: HOSPITALIZACION }),
    );
    const ajeno = cargoDe();
    t.almacen.agregarCargo(OTRA_CLINICA, ajeno);

    const casos: Array<[string[], number, string]> = [
      [[], 409, 'CUENTA_SIN_CARGOS'],
      [ids(pendiente, ajeno), 404, 'CARGO_NO_ENCONTRADO'],
      [ids(pendiente, facturado), 409, 'CARGO_NO_PENDIENTE'],
      [ids(pendiente, deOtro), 409, 'CARGOS_DE_OTRO_TUTOR'],
      [ids(pendiente, otraSede), 409, 'CARGOS_DE_OTRO_TUTOR'],
      [ids(hospitalizado), 409, 'HOSPITALIZACION_EN_CURSO'],
    ];
    for (const [cargoIds, estado, codigo] of casos) {
      const { body } = await emitir(cargoIds).expect(estado);
      expect(body).toMatchObject({
        codigoError: codigo,
        ruta: '/api/facturas',
        correlacionId: expect.any(String),
      });
      expect(typeof body.mensaje).toBe('string');
    }
    expect(t.almacen.facturas).toHaveLength(0);
    expect(t.almacen.cargo(pendiente.cargoId).estado).toBe('PENDIENTE');
  });

  it('valida el cuerpo: tutorId, cargoIds repetidos o mal formados y campos de más', async () => {
    const [cargo] = sembrar(cargoDe());
    const repetido = [cargo.cargoId, cargo.cargoId];
    for (const cuerpo of [
      { cargoIds: ids(cargo) },
      { tutorId: 'x', cargoIds: ids(cargo) },
      { tutorId: TUTOR_ID },
      { tutorId: TUTOR_ID, cargoIds: 'no-es-lista' },
      { tutorId: TUTOR_ID, cargoIds: ['no-uuid'] },
      { tutorId: TUTOR_ID, cargoIds: repetido },
      { tutorId: TUTOR_ID, cargoIds: Array(501).fill(cargo.cargoId) },
      { tutorId: TUTOR_ID, cargoIds: ids(cargo), total: '1.00' },
    ]) {
      const { body } = await post('/api/facturas', cuerpo).expect(400);
      expect(body.codigoError).toBe('DATOS_INVALIDOS');
    }
    expect(t.almacen.facturas).toHaveLength(0);
  });

  it('rechaza el carácter nulo en el adquiriente con 400', async () => {
    const [cargo] = sembrar(cargoDe());
    await emitir(ids(cargo), {
      tipo: 'OTRO',
      tipoDocumento: 'CC',
      numeroDocumento: '1',
      nombre: 'Ana\u0000',
    }).expect(400);
  });

  it('un importe que no cabe da 400 con detalle sobre cargoIds', async () => {
    const [cargo] = sembrar(cargoDe({ precioUnitario: '9999999999.99' }));
    const { body } = await emitir(ids(cargo)).expect(400);
    expect(body.detalles).toEqual([
      { campo: 'cargoIds', problema: 'El total de la factura excede el importe máximo permitido.' },
    ]);
  });

  it('exige sesión, rol de caja y sede', async () => {
    const [cargo] = sembrar(cargoDe());
    const cuerpo = { tutorId: TUTOR_ID, cargoIds: ids(cargo) };
    await http().post('/api/facturas').send(cuerpo).expect(401);
    expect((await post('/api/facturas', cuerpo, 'VETERINARIO').expect(403)).body.codigoError).toBe(
      'PROHIBIDO',
    );
    expect((await post('/api/facturas', cuerpo, 'CAJERO', null).expect(403)).body.codigoError).toBe(
      'SEDE_NO_PERMITIDA',
    );
    expect(
      (await post('/api/facturas', cuerpo, 'CAJERO', SEDE_OTRA).expect(403)).body.codigoError,
    ).toBe('SEDE_NO_PERMITIDA');
    expect(t.almacen.facturas).toHaveLength(0);
    await post('/api/facturas', cuerpo, 'ADMIN_CLINICA').expect(201);
  });
});

describe('GET /api/cuentas', () => {
  it('lista los tutores con cargos pendientes de la sede activa', async () => {
    sembrar(
      cargoDe(),
      productoExcluido(),
      cargoDe({ tutorId: OTRO_TUTOR_ID, tutorNombre: 'Zoe Pérez', sedeId: SEDE_OTRA }),
      cargoDe({ estado: 'FACTURADO' }),
    );
    t.almacen.agregarCargo(OTRA_CLINICA, cargoDe({ tutorId: OTRO_TUTOR_ID }));
    const { body } = await get('/api/cuentas').expect(200);
    expect(body).toEqual({
      items: [
        {
          tutorId: TUTOR_ID,
          tutorNombre: 'Ana Gómez',
          tutorDocumento: 'CC 0010823',
          cargosPendientes: 2,
          totalEstimado: '89400.00',
          hospitalizacionEnCurso: false,
        },
      ],
      pagina: 1,
      tamanoPagina: 20,
      total: 1,
    });
  });

  it('valida la paginación y la búsqueda', async () => {
    for (const consulta of ['pagina=0', 'tamanoPagina=101', `q=${'a'.repeat(101)}`, 'q=a%00']) {
      expect((await get(`/api/cuentas?${consulta}`).expect(400)).body.codigoError).toBe(
        'DATOS_INVALIDOS',
      );
    }
  });

  it('exige rol de caja y sede', async () => {
    await http().get('/api/cuentas').expect(401);
    await get('/api/cuentas', 'VETERINARIO').expect(403);
    expect((await get('/api/cuentas', 'CAJERO', null).expect(403)).body.codigoError).toBe(
      'SEDE_NO_PERMITIDA',
    );
  });
});

describe('GET /api/cuentas/{tutorId}', () => {
  it('Agrupación: devuelve grupos por mascota y atención con el cálculo estimado', async () => {
    const atenciones = [
      'a1111111-1111-4111-8111-111111111111',
      'a2222222-2222-4222-8222-222222222222',
    ];
    for (const origenId of atenciones) {
      sembrar(
        cargoDe({ origenId }),
        productoExcluido({ origenId, mascotaId: MASCOTA_MAX, mascotaNombre: 'Max' }),
      );
    }
    const { body } = await get('/api/cuentas/' + TUTOR_ID).expect(200);
    expect(body.tutor).toMatchObject({ tutorId: TUTOR_ID, nombre: 'Ana Gómez' });
    expect(body.grupos).toHaveLength(4);
    for (const origenId of atenciones) {
      for (const nombre of ['Luna', 'Max'])
        expect(body.grupos).toContainEqual(
          expect.objectContaining({
            mascota: expect.objectContaining({ nombre }),
            origenId,
            origen: 'ATENCION',
            liquidada: true,
            cargos: [expect.any(Object)],
          }),
        );
    }
    expect(body.totales).toEqual({
      subtotal: '156000.00',
      totalRecargos: '0.00',
      totalImpuestos: '22800.00',
      total: '178800.00',
    });
  });

  it('un tutor sin cargos pendientes responde 200 con grupos vacíos; un id inválido da 404', async () => {
    const { body } = await get(`/api/cuentas/${OTRO_TUTOR_ID}`).expect(200);
    expect(body).toMatchObject({ tutor: null, grupos: [], totales: { total: '0.00' } });
    expect((await get('/api/cuentas/abc').expect(404)).body.codigoError).toBe(
      'TUTOR_NO_ENCONTRADO',
    );
  });
});

describe('GET /api/facturas', () => {
  it('Impresión: devuelve la factura completa y la lista paginada', async () => {
    const [consulta] = sembrar(
      cargoDe({ recargoTipo: 'FESTIVO', recargoPorcentaje: '25.00', recargoValor: '15000.00' }),
    );
    const { facturaId } = (await emitir(ids(consulta)).expect(201)).body;
    const factura = (await get(`/api/facturas/${facturaId}`).expect(200)).body;
    expect(factura).toMatchObject({
      numero: 'FE-1',
      emisor: { razonSocial: 'Patitas SAS' },
      subtotal: '60000.00',
      totalRecargos: '15000.00',
      totalImpuestos: '14250.00',
      total: '89250.00',
      estadoPago: 'PENDIENTE',
      saldo: '89250.00',
      pagos: [],
      emitidaEn: '2026-12-31T23:30:00-05:00',
    });
    expect(factura.lineas[0]).toMatchObject({ recargoTipo: 'FESTIVO', totalLinea: '89250.00' });

    const lista = (await get('/api/facturas?q=fe-1&desde=2026-12-31&hasta=2026-12-31')).body;
    expect(lista.total).toBe(1);
    expect(lista.items[0]).toMatchObject({ numero: 'FE-1', adquirienteNombre: 'Ana Gómez' });
    expect((await get('/api/facturas?desde=2027-01-01')).body.total).toBe(0);
  });

  it('no mezcla clínicas y responde 404 a un id ajeno o inválido', async () => {
    const otraClinica = t.token(OTRA_CLINICA, 'CAJERO');
    const [cargo] = sembrar(cargoDe());
    const { facturaId } = (await emitir(ids(cargo)).expect(201)).body;
    await http().get(`/api/facturas/${facturaId}`).set('Authorization', otraClinica).expect(404);
    const lista = await http().get('/api/facturas').set('Authorization', otraClinica).expect(200);
    expect(lista.body.total).toBe(0);
    expect((await get('/api/facturas/x').expect(404)).body.codigoError).toBe(
      'FACTURA_NO_ENCONTRADA',
    );
  });

  it('fecha histórica de Bogotá en desde', async () => {
    const { body } = await get('/api/facturas?desde=1800-01-01').expect(400);
    expect(body).toMatchObject({ codigoError: 'DATOS_INVALIDOS', detalles: [{ campo: 'desde' }] });
  });
  it.each(['desde', 'hasta'])('fecha extrema en %s devuelve 400 con el campo', async (campo) => {
    const { body } = await get('/api/facturas?' + campo + '=9999-12-31').expect(400);
    expect(body).toMatchObject({ codigoError: 'DATOS_INVALIDOS', detalles: [{ campo }] });
  });
  it('valida filtros y exige rol de caja, pero no sede', async () => {
    for (const consulta of [
      'desde=2026-02-30',
      'estado=BORRADOR',
      'estadoPago=DEBE',
      'pagina=-1',
    ]) {
      await get(`/api/facturas?${consulta}`).expect(400);
    }
    await http().get('/api/facturas').expect(401);
    await get('/api/facturas', 'VETERINARIO').expect(403);
    await get('/api/facturas', 'CAJERO', null).expect(200);
  });
});

describe('POST /api/cargos/{cargoId}/descarte', () => {
  const motivo = 'Cortesía de la clínica';

  it('Descartar: el administrador descarta un cargo pendiente y deja de aparecer en la cuenta', async () => {
    const [cargo, otro] = sembrar(cargoDe(), cargoDe());
    const { body } = await post(
      `/api/cargos/${cargo.cargoId}/descarte`,
      { motivo },
      'ADMIN_CLINICA',
    ).expect(200);
    expect(body).toEqual({
      cargoId: cargo.cargoId,
      estado: 'DESCARTADO',
      motivoDescarte: motivo,
      descartadoPor: USUARIO_1,
    });
    const cuenta = (await get(`/api/cuentas/${TUTOR_ID}`).expect(200)).body;
    expect(cuenta.grupos[0].cargos.map((c: { cargoId: string }) => c.cargoId)).toEqual([
      otro.cargoId,
    ]);
    expect((await emitir(ids(cargo)).expect(409)).body.codigoError).toBe('CARGO_NO_PENDIENTE');
  });

  it('Ya facturado: 409 CARGO_NO_PENDIENTE', async () => {
    const [cargo] = sembrar(cargoDe({ estado: 'FACTURADO' }));
    const { body } = await post(
      `/api/cargos/${cargo.cargoId}/descarte`,
      { motivo },
      'ADMIN_CLINICA',
    ).expect(409);
    expect(body.codigoError).toBe('CARGO_NO_PENDIENTE');
  });

  it('el cajero no puede descartar (403) y el cargo sigue pendiente', async () => {
    const [cargo] = sembrar(cargoDe());
    await post(`/api/cargos/${cargo.cargoId}/descarte`, { motivo }, 'CAJERO').expect(403);
    await http().post(`/api/cargos/${cargo.cargoId}/descarte`).send({ motivo }).expect(401);
    expect(t.almacen.cargo(cargo.cargoId).estado).toBe('PENDIENTE');
  });

  it('un cargo ajeno o con id inválido da 404; un motivo corto, largo o ausente da 400', async () => {
    const [cargo] = sembrar(cargoDe());
    const ajeno = cargoDe();
    t.almacen.agregarCargo(OTRA_CLINICA, ajeno);
    const admin = (id: string, cuerpo: unknown) =>
      post(`/api/cargos/${id}/descarte`, cuerpo, 'ADMIN_CLINICA');
    expect((await admin(ajeno.cargoId, { motivo }).expect(404)).body.codigoError).toBe(
      'CARGO_NO_ENCONTRADO',
    );
    await admin('no-uuid', { motivo }).expect(404);
    for (const cuerpo of [{ motivo: 'corto' }, { motivo: 'm'.repeat(501) }, {}, { motivo: 5 }]) {
      expect((await admin(cargo.cargoId, cuerpo).expect(400)).body.codigoError).toBe(
        'DATOS_INVALIDOS',
      );
    }
    expect(t.almacen.cargo(cargo.cargoId).estado).toBe('PENDIENTE');
  });
});

describe('OpenAPI', () => {
  it('publica los seis endpoints con roles, errores y ejemplos', async () => {
    const { body } = await http().get('/docs-json').expect(200);
    const rutas = [
      ['/api/cuentas', 'get'],
      ['/api/cuentas/{tutorId}', 'get'],
      ['/api/facturas', 'post'],
      ['/api/facturas', 'get'],
      ['/api/facturas/{facturaId}', 'get'],
      ['/api/cargos/{cargoId}/descarte', 'post'],
    ] as const;
    for (const [ruta, metodo] of rutas) {
      const operacion = body.paths[ruta]?.[metodo];
      expect(operacion).toBeDefined();
      expect(operacion.security).toContainEqual({ bearer: [] });
      expect(JSON.stringify(operacion)).toContain('example');
    }
    const descarte = body.paths['/api/cargos/{cargoId}/descarte'].post;
    expect(JSON.stringify(descarte)).toContain('ADMIN_CLINICA');
    expect(JSON.stringify(body.paths['/api/facturas'].post)).toContain('X-Sede-Id');
  });
});
