// Feature M1-002
// Caso de uso «Gestionar servicios y precio base» con puertos en memoria. Cada escenario de la spec
// lleva su nombre.
import { GestionarServiciosYPrecioBaseService } from '../../../src/application/services/catalogos/gestionar-servicios-y-precio-base.service';
import { CodigoServicioDuplicadoError } from '../../../src/domain/errors/codigo-servicio-duplicado.error';
import {
  DatosInvalidosError,
  ProhibidoError,
  VersionEnConflictoError,
} from '../../../src/domain/errors/error-dominio';
import { PrecioInvalidoError } from '../../../src/domain/errors/precio-invalido.error';
import { ServicioNoEncontradoError } from '../../../src/domain/errors/servicio-no-encontrado.error';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import type { CrearServicioComando } from '../../../src/domain/ports/in/catalogos/gestionar-servicios-y-precio-base.use-case';
import { GeneradorIdSecuencial } from '../../support/catalogos-memoria';
import { TransaccionMemoria } from '../../support/dobles';
import {
  AlmacenServicios,
  HistorialPreciosMemoria,
  ServiciosMemoria,
} from '../../support/servicios-memoria';

const CLINICA_A = 'a0a0a0a0-0000-4000-8000-000000000001';
const CLINICA_B = 'b0b0b0b0-0000-4000-8000-000000000002';

const actorDe = (
  clinicaId: string | null = CLINICA_A,
  nombre = 'Ana',
  usuarioId = 'u-1',
): UsuarioAutenticado => ({
  usuarioId,
  clinicaId,
  nombre,
  roles: ['ADMIN_CLINICA'],
  sedes: [],
  zonaHoraria: 'America/Bogota',
});

function armar() {
  const almacen = new AlmacenServicios();
  const transaccion = new TransaccionMemoria();
  transaccion.registrar(almacen);
  const servicio = new GestionarServiciosYPrecioBaseService(
    transaccion,
    new ServiciosMemoria(almacen),
    new HistorialPreciosMemoria(almacen),
    new GeneradorIdSecuencial(),
  );
  return { almacen, transaccion, servicio, admin: actorDe() };
}

const comando = (cambios: Partial<CrearServicioComando> = {}): CrearServicioComando => ({
  codigo: 'CONS-GEN',
  nombre: 'Consulta general',
  categoria: 'CONSULTA',
  duracionMin: 30,
  agendable: true,
  precioBase: '60000',
  categoriaImpuesto: 'GENERAL',
  ...cambios,
});
const edicion = (version: number, cambios: Record<string, unknown> = {}) => {
  const { codigo: _codigo, ...resto } = comando();
  return { ...resto, version, ...cambios };
};

describe('US1 · Crear y editar servicios', () => {
  it('Crear servicio: queda activo y aparece en el catálogo', async () => {
    const { servicio, admin } = armar();
    const creado = await servicio.crear(admin, comando());
    expect(creado).toMatchObject({
      codigo: 'CONS-GEN',
      nombre: 'Consulta general',
      duracionMin: 30,
      precioBase: '60000.00',
      categoriaImpuesto: 'GENERAL',
      agendable: true,
      activo: true,
      archivadoEn: null,
      version: 1,
    });
    expect(creado.actualizadoEn).toMatch(/-05:00$/);
    const lista = await servicio.listar(admin, {});
    expect(lista).toMatchObject({ pagina: 1, tamanoPagina: 20, total: 1 });
    expect(lista.items.map((s) => s.servicioId)).toEqual([creado.servicioId]);
  });

  it('Código repetido: se rechaza con CODIGO_SERVICIO_DUPLICADO y no crea nada', async () => {
    const { servicio, almacen, admin } = armar();
    await servicio.crear(admin, comando());
    await expect(servicio.crear(admin, comando({ nombre: 'Otra' }))).rejects.toThrow(
      CodigoServicioDuplicadoError,
    );
    expect(almacen.servicios.size).toBe(1);
  });

  it('el código se repite entre clínicas distintas sin problema', async () => {
    const { servicio } = armar();
    await servicio.crear(actorDe(CLINICA_A), comando());
    await expect(servicio.crear(actorDe(CLINICA_B), comando())).resolves.toMatchObject({
      codigo: 'CONS-GEN',
    });
  });

  it('Precio por tamaño: se guardan los precios por tamaño y se devuelven normalizados', async () => {
    const { servicio, admin } = armar();
    const creado = await servicio.crear(
      admin,
      comando({
        codigo: 'BANO',
        categoria: 'PELUQUERIA',
        preciosPorTamano: { GRANDE: '70000', PEQUENO: '40000.5' },
      }),
    );
    expect(creado.preciosPorTamano).toEqual({ PEQUENO: '40000.50', GRANDE: '70000.00' });
  });

  it('un precio malo es PRECIO_INVALIDO y un dato malo, DATOS_INVALIDOS; no queda nada guardado', async () => {
    const { servicio, almacen, admin } = armar();
    await expect(servicio.crear(admin, comando({ precioBase: '60000.123' }))).rejects.toThrow(
      PrecioInvalidoError,
    );
    await expect(servicio.crear(admin, comando({ precioBase: 60000 }))).rejects.toThrow(
      PrecioInvalidoError,
    );
    await expect(servicio.crear(admin, comando({ duracionMin: 7 }))).rejects.toThrow(
      DatosInvalidosError,
    );
    expect(almacen.servicios.size).toBe(0);
  });

  it('un actor sin clínica (superadministrador) no puede usar el catálogo', async () => {
    const { servicio } = armar();
    await expect(servicio.listar(actorDe(null), {})).rejects.toThrow(ProhibidoError);
    await expect(servicio.crear(actorDe(null), comando())).rejects.toThrow(ProhibidoError);
  });

  it('Editar: reemplaza los campos, no cambia el código y sube la versión', async () => {
    const { servicio, admin } = armar();
    const creado = await servicio.crear(admin, comando());
    const editado = await servicio.editar(
      admin,
      creado.servicioId,
      edicion(1, { nombre: 'Consulta', duracionMin: 45 }),
    );
    expect(editado).toMatchObject({
      codigo: 'CONS-GEN',
      nombre: 'Consulta',
      duracionMin: 45,
      version: 2,
    });
  });

  it('Editar con una versión vieja es VERSION_EN_CONFLICTO y no cambia nada', async () => {
    const { servicio, admin } = armar();
    const creado = await servicio.crear(admin, comando());
    await servicio.editar(admin, creado.servicioId, edicion(1, { nombre: 'Primera' }));
    await expect(
      servicio.editar(admin, creado.servicioId, edicion(1, { nombre: 'Segunda' })),
    ).rejects.toThrow(VersionEnConflictoError);
    expect((await servicio.listar(admin, {})).items[0].nombre).toBe('Primera');
  });

  it('Editar cuando otra persona se adelanta entre la lectura y el guardado es VERSION_EN_CONFLICTO y no deja historial', async () => {
    const { servicio, almacen, admin } = armar();
    const creado = await servicio.crear(admin, comando());
    almacen.conflictosPendientes = 1;
    await expect(
      servicio.editar(admin, creado.servicioId, edicion(1, { precioBase: '65000' })),
    ).rejects.toThrow(VersionEnConflictoError);
    expect(almacen.historial).toHaveLength(0);
  });

  it('Editar un servicio de otra clínica o inexistente es SERVICIO_NO_ENCONTRADO', async () => {
    const { servicio, admin } = armar();
    const ajeno = await servicio.crear(actorDe(CLINICA_B), comando());
    await expect(servicio.editar(admin, ajeno.servicioId, edicion(1))).rejects.toThrow(
      ServicioNoEncontradoError,
    );
    await expect(servicio.editar(admin, 'no-existe', edicion(1))).rejects.toThrow(
      ServicioNoEncontradoError,
    );
  });

  it('Listar filtra por texto (código o nombre), por categoría y pagina', async () => {
    const { servicio, admin } = armar();
    await servicio.crear(admin, comando());
    await servicio.crear(
      admin,
      comando({ codigo: 'CIR-01', nombre: 'Esterilización', categoria: 'CIRUGIA' }),
    );
    await servicio.crear(
      admin,
      comando({ codigo: 'BANO', nombre: 'Baño', categoria: 'PELUQUERIA' }),
    );
    expect((await servicio.listar(admin, { q: 'cons' })).items.map((s) => s.codigo)).toEqual([
      'CONS-GEN',
    ]);
    expect((await servicio.listar(admin, { q: 'ESTERI' })).items.map((s) => s.codigo)).toEqual([
      'CIR-01',
    ]);
    expect(
      (await servicio.listar(admin, { categoria: 'PELUQUERIA' })).items.map((s) => s.codigo),
    ).toEqual(['BANO']);
    const pagina = await servicio.listar(admin, { pagina: '2', tamanoPagina: '2' });
    expect(pagina).toMatchObject({ pagina: 2, tamanoPagina: 2, total: 3 });
    expect(pagina.items).toHaveLength(1);
    await expect(servicio.listar(admin, { tamanoPagina: '500' })).rejects.toThrow(
      DatosInvalidosError,
    );
  });

  it('Listar solo ve la clínica del actor', async () => {
    const { servicio } = armar();
    await servicio.crear(actorDe(CLINICA_A), comando());
    expect((await servicio.listar(actorDe(CLINICA_B), {})).total).toBe(0);
  });
});

describe('US2 · Historial de precios, atenciones en borrador y archivar', () => {
  it('Cambio de precio: queda una entrada con ambos valores, quién y cuándo', async () => {
    const { servicio, admin } = armar();
    const creado = await servicio.crear(admin, comando());
    await servicio.editar(admin, creado.servicioId, edicion(1, { precioBase: '65000' }));
    const { items } = await servicio.historialDePrecios(admin, creado.servicioId);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      precioAnterior: '60000.00',
      precioNuevo: '65000.00',
      preciosPorTamanoAnterior: {},
      preciosPorTamanoNuevo: {},
      cambiadoPor: 'u-1',
      cambiadoPorNombre: 'Ana',
    });
    expect(items[0].cambiadoEn).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-05:00$/);
  });

  it('un cambio solo de precios por tamaño también queda en el historial; uno de otro campo, no', async () => {
    const { servicio, admin } = armar();
    const creado = await servicio.crear(admin, comando({ preciosPorTamano: { GRANDE: '70000' } }));
    await servicio.editar(
      admin,
      creado.servicioId,
      edicion(1, { preciosPorTamano: { GRANDE: '75000' } }),
    );
    await servicio.editar(
      admin,
      creado.servicioId,
      edicion(2, {
        preciosPorTamano: { GRANDE: '75000.00' },
        nombre: 'Otro nombre',
        duracionMin: 60,
      }),
    );
    const { items } = await servicio.historialDePrecios(admin, creado.servicioId);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      precioAnterior: '60000.00',
      precioNuevo: '60000.00',
      preciosPorTamanoAnterior: { GRANDE: '70000.00' },
      preciosPorTamanoNuevo: { GRANDE: '75000.00' },
    });
  });

  it('el historial va del más reciente al más antiguo y cada quien aparece con su nombre', async () => {
    const { servicio, admin } = armar();
    const creado = await servicio.crear(admin, comando());
    await servicio.editar(admin, creado.servicioId, edicion(1, { precioBase: '65000' }));
    await servicio.editar(
      actorDe(CLINICA_A, 'Luis', 'u-2'),
      creado.servicioId,
      edicion(2, { precioBase: '0' }),
    );
    const { items } = await servicio.historialDePrecios(admin, creado.servicioId);
    expect(items.map((i) => [i.precioAnterior, i.precioNuevo, i.cambiadoPorNombre])).toEqual([
      ['65000.00', '0.00', 'Luis'],
      ['60000.00', '65000.00', 'Ana'],
    ]);
  });

  it('el cambio de precio y su historial son atómicos: si el historial falla, el precio no cambia', async () => {
    const { servicio, almacen, admin } = armar();
    const creado = await servicio.crear(admin, comando());
    almacen.falloAlAgregarHistorial = new Error('caída del historial');
    await expect(
      servicio.editar(admin, creado.servicioId, edicion(1, { precioBase: '65000' })),
    ).rejects.toThrow('caída del historial');
    almacen.falloAlAgregarHistorial = null;
    const actual = (await servicio.listar(admin, {})).items[0];
    expect(actual).toMatchObject({ precioBase: '60000.00', version: 1 });
    expect(almacen.historial).toHaveLength(0);
  });

  it('Atención en borrador: el servicio ya expone el precio nuevo (65.000) para cuando se finalice', async () => {
    const { servicio, admin } = armar();
    const creado = await servicio.crear(admin, comando());
    await servicio.editar(admin, creado.servicioId, edicion(1, { precioBase: '65000' }));
    expect((await servicio.listar(admin, {})).items[0].precioBase).toBe('65000.00');
  });

  it('Archivar: deja de estar en el catálogo, conserva sus datos y no se puede archivar ni editar otra vez', async () => {
    const { servicio, almacen, admin } = armar();
    const creado = await servicio.crear(admin, comando());
    const archivado = await servicio.archivar(admin, creado.servicioId, 1);
    expect(archivado).toMatchObject({ activo: false, version: 2 });
    expect(archivado.archivadoEn).toMatch(/-05:00$/);
    expect((await servicio.listar(admin, {})).total).toBe(0);
    expect((await servicio.listar(admin, { incluirArchivados: true })).items).toHaveLength(1);
    expect(almacen.servicios.size).toBe(1);
    await expect(servicio.archivar(admin, creado.servicioId, 2)).rejects.toThrow(
      ServicioNoEncontradoError,
    );
    await expect(servicio.editar(admin, creado.servicioId, edicion(2))).rejects.toThrow(
      ServicioNoEncontradoError,
    );
  });

  it('Archivar con una versión vieja es VERSION_EN_CONFLICTO y el servicio sigue activo', async () => {
    const { servicio, admin } = armar();
    const creado = await servicio.crear(admin, comando());
    await servicio.editar(admin, creado.servicioId, edicion(1, { nombre: 'Nuevo' }));
    await expect(servicio.archivar(admin, creado.servicioId, 1)).rejects.toThrow(
      VersionEnConflictoError,
    );
    expect((await servicio.listar(admin, {})).total).toBe(1);
  });

  it('el historial de un servicio archivado o inexistente es SERVICIO_NO_ENCONTRADO, pero lo guardado se conserva', async () => {
    const { servicio, almacen, admin } = armar();
    const creado = await servicio.crear(admin, comando());
    await servicio.editar(admin, creado.servicioId, edicion(1, { precioBase: '65000' }));
    await servicio.archivar(admin, creado.servicioId, 2);
    await expect(servicio.historialDePrecios(admin, creado.servicioId)).rejects.toThrow(
      ServicioNoEncontradoError,
    );
    await expect(servicio.historialDePrecios(admin, 'no-existe')).rejects.toThrow(
      ServicioNoEncontradoError,
    );
    expect(almacen.historial).toHaveLength(1);
  });

  it('el código de un servicio archivado queda libre para uno nuevo, y solo uno activo lo tiene', async () => {
    const { servicio, admin } = armar();
    const viejo = await servicio.crear(admin, comando());
    await servicio.archivar(admin, viejo.servicioId, 1);
    const nuevo = await servicio.crear(admin, comando({ precioBase: '70000' }));
    expect(nuevo.servicioId).not.toBe(viejo.servicioId);
    await expect(servicio.crear(admin, comando())).rejects.toThrow(CodigoServicioDuplicadoError);
    const todos = await servicio.listar(admin, { incluirArchivados: true });
    expect(todos.items.filter((s) => s.codigo === 'CONS-GEN')).toHaveLength(2);
  });

  it('el historial de otra clínica no es visible', async () => {
    const { servicio } = armar();
    const ajeno = await servicio.crear(actorDe(CLINICA_B), comando());
    await expect(servicio.historialDePrecios(actorDe(CLINICA_A), ajeno.servicioId)).rejects.toThrow(
      ServicioNoEncontradoError,
    );
  });
});

describe('Casos límite', () => {
  it('Un servicio de cirugía se crea marcado como «requiere consentimiento»; se puede cambiar', async () => {
    const { servicio, admin } = armar();
    const cirugia = await servicio.crear(
      admin,
      comando({ codigo: 'CIR-01', categoria: 'CIRUGIA' }),
    );
    expect(cirugia.requiereConsentimiento).toBe(true);
    const cambiado = await servicio.editar(
      admin,
      cirugia.servicioId,
      edicion(1, { categoria: 'CIRUGIA', requiereConsentimiento: false }),
    );
    expect(cambiado.requiereConsentimiento).toBe(false);
  });

  it('Un precio 0 es válido (control gratuito)', async () => {
    const { servicio, admin } = armar();
    expect(await servicio.crear(admin, comando({ precioBase: '0' }))).toMatchObject({
      precioBase: '0.00',
    });
  });
});
