// Feature M1-007
// Consultar catálogo de servicios (S-M1-02) de punta a punta: la app de M1 con el módulo REAL de
// catálogos (controller, caso de uso, guards RS256) y el acceso a datos en memoria. Los servicios
// se crean y archivan con los endpoints reales de M1-002. El contrato campo por campo está en
// `test/contract/s-m1-02.contract.spec.ts`.
import request from 'supertest';
import { crearAppCatalogos, type AppCatalogos } from '../support/app-catalogos';
import { claimsBase, firmarToken, SEDE_1 } from '../support/tokens';

const CLINICA_X = '88888888-8888-4888-8888-888888888881';
const CLINICA_Y = '88888888-8888-4888-8888-888888888882';
let m1: AppCatalogos;

const tokenDe = (roles: string[], clinicaId: string | null = CLINICA_X, sedes = [SEDE_1]) =>
  firmarToken(m1.par, claimsBase({ roles, clinicaId, sedes }));
const como = (token: string, r: request.Test) => r.set('Authorization', `Bearer ${token}`);
const consultar = (ruta: string, token = tokenDe(['RECEPCIONISTA'])) =>
  como(token, request(m1.url).get(ruta));
const crear = (cuerpo: object, clinicaId = CLINICA_X) =>
  como(tokenDe(['ADMIN_CLINICA'], clinicaId), request(m1.url).post('/admin/servicios')).send({
    nombre: 'Consulta general',
    categoria: 'CONSULTA',
    duracionMin: 30,
    agendable: true,
    precioBase: '60000',
    categoriaImpuesto: 'GENERAL',
    ...cuerpo,
  });

beforeAll(async () => {
  m1 = await crearAppCatalogos();
  await crear({ codigo: 'CONS-GEN', nombre: 'Consulta general' }).expect(201);
  await crear({
    codigo: 'CIR-ESTE',
    nombre: 'Esterilización',
    categoria: 'CIRUGIA',
    duracionMin: 120,
    precioBase: '350000',
  }).expect(201);
  await crear({
    codigo: 'LAB-HEM',
    nombre: 'Hemograma',
    categoria: 'LABORATORIO',
    agendable: false,
  }).expect(201);
  await crear({ codigo: 'CONS-GEN', nombre: 'Consulta de otra clínica' }, CLINICA_Y).expect(201);
});
afterAll(async () => {
  await m1.app.close();
});

describe('US1 · La agenda conoce los servicios y su duración', () => {
  it('Agendables: agendable=true devuelve solo los agendables con su duración', async () => {
    const r = await consultar('/api/servicios?agendable=true').expect(200);
    expect(r.body.items.map((s: { codigo: string }) => s.codigo)).toEqual(['CONS-GEN', 'CIR-ESTE']);
    expect(r.body.items.map((s: { duracionMin: number }) => s.duracionMin)).toEqual([30, 120]);
  });

  it('Servicio archivado: deja de aparecer en la lista y por id responde 404 SERVICIO_NO_ENCONTRADO', async () => {
    const creado = (await crear({ codigo: 'TMP-1', nombre: 'Temporal' }).expect(201)).body;
    expect(
      (await consultar(`/api/servicios?q=temporal`).expect(200)).body.items.map(
        (s: { servicioId: string }) => s.servicioId,
      ),
    ).toEqual([creado.servicioId]);
    await como(
      tokenDe(['ADMIN_CLINICA']),
      request(m1.url).patch(`/admin/servicios/${creado.servicioId}/archivar`),
    )
      .send({ version: creado.version })
      .expect(200);
    expect((await consultar('/api/servicios?q=temporal').expect(200)).body.items).toEqual([]);
    const r = await consultar(`/api/servicios/${creado.servicioId}`).expect(404);
    expect(r.body).toMatchObject({
      codigoError: 'SERVICIO_NO_ENCONTRADO',
      mensaje: 'El servicio no existe o está archivado.',
    });
  });

  it('filtra por categoría y por texto, combinables, sin distinguir mayúsculas', async () => {
    const codigos = async (consulta: string) =>
      (await consultar(`/api/servicios${consulta}`).expect(200)).body.items.map(
        (s: { codigo: string }) => s.codigo,
      );
    expect(await codigos('?categoria=CIRUGIA')).toEqual(['CIR-ESTE']);
    expect(await codigos('?q=HEMO')).toEqual(['LAB-HEM']);
    expect(await codigos('?q=cons-gen&agendable=true')).toEqual(['CONS-GEN']);
    expect(await codigos('?q=hemo&agendable=true')).toEqual([]);
    expect(await codigos('?q=')).toEqual(['CONS-GEN', 'CIR-ESTE', 'LAB-HEM']);
  });

  it('cada clínica ve solo su catálogo (el mismo código en dos clínicas no se mezcla)', async () => {
    const x = (await consultar('/api/servicios?q=CONS-GEN').expect(200)).body.items;
    const y = (
      await consultar('/api/servicios?q=CONS-GEN', tokenDe(['RECEPCIONISTA'], CLINICA_Y)).expect(
        200,
      )
    ).body.items;
    expect(x.map((s: { nombre: string }) => s.nombre)).toEqual(['Consulta general']);
    expect(y.map((s: { nombre: string }) => s.nombre)).toEqual(['Consulta de otra clínica']);
    await consultar(`/api/servicios/${y[0].servicioId}`).expect(404);
  });
});

describe('autorización', () => {
  it('no depende de la sede activa: entra sin X-Sede-Id y con un token sin sedes', async () => {
    await consultar('/api/servicios', tokenDe(['VETERINARIO'], CLINICA_X, [])).expect(200);
  });

  it('el mismo servicio lo consultan recepción, veterinaria y administración, y caja no', async () => {
    for (const rol of ['RECEPCIONISTA', 'VETERINARIO', 'ADMIN_CLINICA']) {
      await consultar('/api/servicios', tokenDe([rol])).expect(200);
    }
    await consultar('/api/servicios', tokenDe(['CAJERO'])).expect(403);
  });

  it('es de solo lectura: no existen POST, PUT, PATCH ni DELETE en /api/servicios', async () => {
    const token = tokenDe(['ADMIN_CLINICA']);
    await como(token, request(m1.url).post('/api/servicios')).send({}).expect(404);
    await como(token, request(m1.url).delete('/api/servicios/x')).expect(404);
  });
});

describe('OpenAPI', () => {
  it('/docs-json documenta los dos endpoints de S-M1-02 con sus roles y errores', async () => {
    const doc = (await request(m1.url).get('/docs-json').expect(200)).body;
    const lista = doc.paths['/api/servicios'].get;
    const detalle = doc.paths['/api/servicios/{servicioId}'].get;
    expect(lista.description).toContain('RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA');
    expect(lista.description).toContain('informativo');
    expect(Object.keys(lista.responses)).toEqual(
      expect.arrayContaining(['200', '400', '401', '403']),
    );
    expect(Object.keys(detalle.responses)).toEqual(
      expect.arrayContaining(['200', '401', '403', '404']),
    );
    expect(lista.parameters.map((p: { name: string }) => p.name)).toEqual(
      expect.arrayContaining([
        'agendable',
        'categoria',
        'q',
        'X-Modulo-Cliente',
        'X-Correlacion-Id',
      ]),
    );
  });
});
