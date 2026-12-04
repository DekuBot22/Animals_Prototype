// Feature M4-001
// Caso de uso «Gestionar proveedores» con el acceso a datos en memoria y reloj fijo.
import { GestionarProveedoresService } from '../../../src/application/services/catalogo/gestionar-proveedores.service';
import { ProhibidoError, VersionEnConflictoError } from '../../../src/domain/errors/error-dominio';
import { NitInvalidoError } from '../../../src/domain/errors/nit-invalido.error';
import { ProveedorDuplicadoError } from '../../../src/domain/errors/proveedor-duplicado.error';
import { ProveedorNoEncontradoError } from '../../../src/domain/errors/proveedor-no-encontrado.error';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { AlmacenProveedores, ProveedoresMemoria } from '../../support/proveedores-memoria';

const AHORA = new Date('2026-12-04T15:30:00.000Z');
const CLINICA_A = 'c0000000-0000-4000-8000-00000000000a';
const CLINICA_B = 'c0000000-0000-4000-8000-00000000000b';

const actor = (roles: string[], clinicaId: string | null = CLINICA_A): UsuarioAutenticado => ({
  usuarioId: 'u0000000-0000-4000-8000-000000000001',
  clinicaId,
  nombre: 'Ana',
  roles,
  sedes: [],
  zonaHoraria: 'America/Bogota',
});
const admin = actor(['ADMIN_CLINICA']);
const auxiliar = actor(['AUX_FARMACIA']);

const datos = (cambios: Record<string, unknown> = {}) => ({
  nit: '900123456',
  digitoVerificacion: '8',
  razonSocial: 'Distribuidora del Caribe',
  email: 'pedidos@proveedor.example',
  ...cambios,
});

function crearServicio() {
  const almacen = new AlmacenProveedores();
  let n = 0;
  const servicio = new GestionarProveedoresService(
    new ProveedoresMemoria(almacen),
    { nuevoId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` },
    { ahora: () => AHORA },
  );
  return { almacen, servicio };
}

describe('GestionarProveedoresService', () => {
  it('Crear: guarda el proveedor activo con la auditoría del actor y la clínica del token', async () => {
    const { servicio, almacen } = crearServicio();
    const r = await servicio.crear(admin, datos());
    expect(r).toEqual({ proveedorId: expect.any(String), version: 1 });
    expect(almacen.proveedores.get(r.proveedorId)).toMatchObject({
      clinicaId: CLINICA_A,
      activo: true,
    });
    expect(almacen.auditoria.get(r.proveedorId)).toEqual({
      creadoPor: admin.usuarioId,
      actualizadoPor: admin.usuarioId,
    });
  });

  it('sin clínica en el token no hace nada y responde PROHIBIDO', async () => {
    const { servicio } = crearServicio();
    await expect(servicio.crear(actor(['ADMIN_CLINICA'], null), datos())).rejects.toBeInstanceOf(
      ProhibidoError,
    );
    await expect(servicio.listar(actor(['ADMIN_CLINICA'], null), {})).rejects.toBeInstanceOf(
      ProhibidoError,
    );
  });

  it('NIT repetido en la clínica: PROVEEDOR_DUPLICADO; el mismo NIT en otra clínica sí se permite', async () => {
    const { servicio } = crearServicio();
    await servicio.crear(admin, datos());
    await expect(servicio.crear(admin, datos({ razonSocial: 'Otra' }))).rejects.toBeInstanceOf(
      ProveedorDuplicadoError,
    );
    await expect(
      servicio.crear(actor(['ADMIN_CLINICA'], CLINICA_B), datos()),
    ).resolves.toBeDefined();
  });

  it('NIT repetido con puntos se detecta igual (se guarda normalizado)', async () => {
    const { servicio } = crearServicio();
    await servicio.crear(admin, datos());
    await expect(servicio.crear(admin, datos({ nit: '900.123.456' }))).rejects.toBeInstanceOf(
      ProveedorDuplicadoError,
    );
  });

  it('carrera: si el índice único salta después de la validación, también es PROVEEDOR_DUPLICADO', async () => {
    const { servicio, almacen } = crearServicio();
    almacen.carrerasPendientes = 1;
    await expect(servicio.crear(admin, datos())).rejects.toBeInstanceOf(ProveedorDuplicadoError);
  });

  it('NIT inválido: NIT_INVALIDO y no guarda nada', async () => {
    const { servicio, almacen } = crearServicio();
    await expect(servicio.crear(admin, datos({ digitoVerificacion: '3' }))).rejects.toBeInstanceOf(
      NitInvalidoError,
    );
    expect(almacen.proveedores.size).toBe(0);
  });

  it('Inactivar y Reactivar: editar con activo falso/verdadero, con la versión nueva y la hora del reloj', async () => {
    const { servicio, almacen } = crearServicio();
    const { proveedorId } = await servicio.crear(admin, datos());
    const inactivo = await servicio.editar(admin, proveedorId, {
      ...datos(),
      activo: false,
      version: 1,
    });
    expect(inactivo).toMatchObject({ activo: false, version: 2, nit: '900123456' });
    expect(inactivo.actualizadoEn).toBe('2026-12-04T10:30:00-05:00');
    const reactivo = await servicio.editar(admin, proveedorId, {
      ...datos(),
      activo: true,
      version: 2,
    });
    expect(reactivo).toMatchObject({ activo: true, version: 3 });
    // El historial se conserva: el proveedor sigue en el almacén (nada se borra).
    expect(almacen.proveedores.has(proveedorId)).toBe(true);
  });

  it('editar: proveedor inexistente o de otra clínica es PROVEEDOR_NO_ENCONTRADO', async () => {
    const { servicio } = crearServicio();
    const { proveedorId } = await servicio.crear(admin, datos());
    const cuerpo = { ...datos(), activo: true, version: 1 };
    await expect(
      servicio.editar(actor(['ADMIN_CLINICA'], CLINICA_B), proveedorId, cuerpo),
    ).rejects.toBeInstanceOf(ProveedorNoEncontradoError);
    await expect(
      servicio.editar(admin, 'ffffffff-ffff-4fff-8fff-ffffffffffff', cuerpo),
    ).rejects.toBeInstanceOf(ProveedorNoEncontradoError);
  });

  it('editar con una versión vieja, o si otra persona se adelanta al guardar: VERSION_EN_CONFLICTO', async () => {
    const { servicio, almacen } = crearServicio();
    const { proveedorId } = await servicio.crear(admin, datos());
    await servicio.editar(admin, proveedorId, { ...datos(), activo: true, version: 1 });
    await expect(
      servicio.editar(admin, proveedorId, { ...datos(), activo: true, version: 1 }),
    ).rejects.toBeInstanceOf(VersionEnConflictoError);
    almacen.conflictosPendientes = 1;
    await expect(
      servicio.editar(admin, proveedorId, { ...datos(), activo: true, version: 2 }),
    ).rejects.toBeInstanceOf(VersionEnConflictoError);
  });

  it('editar con el NIT de otro proveedor de la clínica: PROVEEDOR_DUPLICADO', async () => {
    const { servicio } = crearServicio();
    await servicio.crear(admin, datos());
    const otro = await servicio.crear(admin, datos({ nit: '800197268', digitoVerificacion: '4' }));
    await expect(
      servicio.editar(admin, otro.proveedorId, { ...datos(), activo: true, version: 1 }),
    ).rejects.toBeInstanceOf(ProveedorDuplicadoError);
  });

  it('FR-003: el auxiliar de farmacia solo ve activos aunque pida inactivos; el administrador filtra', async () => {
    const { servicio } = crearServicio();
    const a = await servicio.crear(admin, datos({ razonSocial: 'Activa' }));
    const b = await servicio.crear(
      admin,
      datos({ nit: '800197268', digitoVerificacion: '4', razonSocial: 'Bajo' }),
    );
    await servicio.editar(admin, b.proveedorId, {
      ...datos({ nit: '800197268', digitoVerificacion: '4', razonSocial: 'Bajo' }),
      activo: false,
      version: 1,
    });
    const delAuxiliar = await servicio.listar(auxiliar, { activo: false });
    expect(delAuxiliar.items.map((p) => p.proveedorId)).toEqual([a.proveedorId]);
    expect((await servicio.listar(admin, {})).total).toBe(2);
    expect(
      (await servicio.listar(admin, { activo: false })).items.map((p) => p.razonSocial),
    ).toEqual(['Bajo']);
  });

  it('listar: busca por razón social, contacto o NIT con puntos, pagina y trae la versión', async () => {
    const { servicio } = crearServicio();
    await servicio.crear(admin, datos({ razonSocial: 'Zeta Vet', contacto: 'Luis' }));
    await servicio.crear(
      admin,
      datos({ nit: '800197268', digitoVerificacion: '4', razonSocial: 'Alfa Vet' }),
    );
    const todos = await servicio.listar(admin, {});
    expect(todos.items.map((p) => p.razonSocial)).toEqual(['Alfa Vet', 'Zeta Vet']);
    expect(todos.items[0]).toMatchObject({ version: 1, nit: '800197268', digitoVerificacion: '4' });
    expect((await servicio.listar(admin, { q: 'zeta' })).total).toBe(1);
    expect((await servicio.listar(admin, { q: 'luis' })).total).toBe(1);
    expect((await servicio.listar(admin, { q: '800.197' })).total).toBe(1);
    const pagina = await servicio.listar(admin, { pagina: 2, tamanoPagina: 1 });
    expect(pagina).toMatchObject({ pagina: 2, tamanoPagina: 1, total: 2 });
    expect(pagina.items.map((p) => p.razonSocial)).toEqual(['Zeta Vet']);
  });

  it('listar: un proveedor de otra clínica no aparece', async () => {
    const { servicio } = crearServicio();
    await servicio.crear(actor(['ADMIN_CLINICA'], CLINICA_B), datos());
    expect((await servicio.listar(admin, {})).total).toBe(0);
  });
});
