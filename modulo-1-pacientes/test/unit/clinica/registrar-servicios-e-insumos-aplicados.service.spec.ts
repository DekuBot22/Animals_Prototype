// Feature M1-010
// T014: el caso de uso «Registrar servicios e insumos aplicados» con sus puertos simulados (sin Nest,
// sin Prisma, sin Farmacia real). Comprueba cada regla y cada error de la spec y del plan, el orden de
// los errores (no existe, finalizada, de otro, datos), el orden de las llamadas (Farmacia FUERA de la
// transacción; el bloqueo del borrador antes de escribir), la transacción (si algo falla, se revierte)
// y que todo se pide con la clínica del token. El dominio puro lo cubre
// `registrar-servicios-e-insumos-aplicados.dominio.spec.ts`.
import { AtencionNoEditableError } from '../../../src/domain/errors/atencion-no-editable.error';
import { AtencionNoEncontradaError } from '../../../src/domain/errors/atencion-no-encontrada.error';
import { DosisNoCorrespondeError } from '../../../src/domain/errors/dosis-no-corresponde.error';
import { DosisRequeridaError } from '../../../src/domain/errors/dosis-requerida.error';
import {
  DatosInvalidosError,
  DependenciaNoDisponibleError,
  ErrorDominio,
  ProhibidoError,
} from '../../../src/domain/errors/error-dominio';
import { LineaNoEncontradaError } from '../../../src/domain/errors/linea-no-encontrada.error';
import { LoteNoValidoError } from '../../../src/domain/errors/lote-no-valido.error';
import { MascotaNoEncontradaError } from '../../../src/domain/errors/mascota-no-encontrada.error';
import { NoEsAutorError } from '../../../src/domain/errors/no-es-autor.error';
import { ProductoNoEncontradoError } from '../../../src/domain/errors/producto-no-encontrado.error';
import { ProximaDosisInvalidaError } from '../../../src/domain/errors/proxima-dosis-invalida.error';
import { ServicioNoEncontradoError } from '../../../src/domain/errors/servicio-no-encontrado.error';
import { RegistrarServiciosEInsumosAplicadosService } from '../../../src/application/services/clinica/registrar-servicios-e-insumos-aplicados.service';
import { DosisDelEsquema } from '../../../src/application/services/clinica/dosis-del-esquema';
import { DosisEsquema } from '../../../src/domain/model/catalogos/esquema-vacunacion';
import { ServicioClinico } from '../../../src/domain/model/catalogos/servicio-clinico';
import { Atencion } from '../../../src/domain/model/clinica/atencion';
import {
  LineaInsumo,
  LineaServicio,
} from '../../../src/domain/model/clinica/linea-servicio-insumo';
import {
  productoDisponibleDesde,
  type ProductoDisponible,
} from '../../../src/domain/model/clinica/producto-disponible';
import type { Mascota } from '../../../src/domain/model/registro/mascota';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import type { ContextoTransaccion } from '../../../src/domain/ports/out/transaccion.port';
import { RelojFijo } from '../../support/atenciones-memoria';
import { productoJeringa, productoVacuna } from '../../support/farmacia-simulada';
import { unaLineaDeInsumo } from '../../support/lineas-ejemplo';
import { unaMascota } from '../../support/mascota-ejemplo';

const CLINICA = 'c-1';
const OTRA_CLINICA = 'c-2';
const ATENCION = 'a-1';
const AUTOR = 'v-1';
const ESPECIE_PERRO = 'esp-perro';
const ESQUEMA = 'esq-1';
const SERVICIO_ID = 'aa11bb22-cc33-4d44-8e55-ff6677889900';
// 2026-12-02 03:55 UTC es el 1-dic 22:55 en Bogotá: «hoy» de la clínica es el 1 de diciembre.
const AHORA = new Date('2026-12-02T03:55:00Z');
const HOY = '2026-12-01';
const LOTE_VACUNA = 'b1111111-1111-4111-8111-111111111111'; // vence 2027-03-31, 4.00 disponibles
const LOTE_AGOTADO = 'b3333333-3333-4333-8333-333333333333'; // 0.00 disponibles

const actor = (cambios: Partial<UsuarioAutenticado> = {}): UsuarioAutenticado => ({
  usuarioId: AUTOR,
  clinicaId: CLINICA,
  nombre: 'Dra. Laura Gómez',
  roles: ['VETERINARIO'],
  sedes: [],
  zonaHoraria: 'America/Bogota',
  ...cambios,
});

const borrador = (cambios: { veterinarioId?: string } = {}): Atencion =>
  Atencion.iniciar(
    {
      id: ATENCION,
      clinicaId: CLINICA,
      sedeId: 's-1',
      mascotaId: 'm-1',
      tutorId: 't-1',
      tipo: 'CONSULTA',
      veterinarioId: cambios.veterinarioId ?? AUTOR,
      veterinarioNombre: 'Dra. Laura Gómez',
    },
    new Date('2026-12-01T10:00:00Z'),
  );
const finalizada = (): Atencion =>
  borrador().conBorrador({ motivo: 'Vómito' }).finalizar(new Date('2026-12-01T11:00:00Z'));

const servicioDelCatalogo = (cambios: Record<string, unknown> = {}): ServicioClinico =>
  ServicioClinico.crear({
    id: SERVICIO_ID,
    clinicaId: CLINICA,
    codigo: 'CON-001',
    nombre: 'Consulta general',
    categoria: 'CONSULTA',
    duracionMin: 30,
    agendable: true,
    requiereConsentimiento: true,
    precioBase: '60000',
    categoriaImpuesto: 'EXENTO',
    ...cambios,
  });

const dosis = (cambios: Partial<ConstructorParameters<typeof DosisEsquema>[0]> = {}) =>
  new DosisEsquema({
    id: 'd-1',
    dosisCodigo: 'RABIA',
    nombre: 'Rabia anual',
    orden: 1,
    edadMinimaSemanas: 12,
    intervaloDias: 365,
    activa: true,
    ...cambios,
  });

const producto = (crudo: unknown): ProductoDisponible => productoDisponibleDesde(crudo);

/** Todo lo que hace el servicio con sus puertos, en orden, para comprobar el orden de las llamadas. */
interface Armado {
  servicio: RegistrarServiciosEInsumosAplicadosService;
  log: string[];
  /** Cuántas transacciones abiertas hay en este momento (Farmacia debe llamarse con 0). */
  profundidad: { valor: number; farmaciaDentro: boolean[] };
  atencion: { actual: Atencion | null };
  bloqueo: { resultado: boolean };
  catalogo: { servicios: ServicioClinico[] };
  farmacia: { productos: ProductoDisponible[]; error: Error | null; llamadas: string[] };
  mascotas: { actual: Mascota | null; consultas: Array<[string, string]> };
  esquema: { dosis: DosisEsquema[]; consultas: Array<[string, string]> };
  servicios: { agregadas: LineaServicio[]; existe: boolean; falla: Error | null };
  insumos: {
    agregadas: LineaInsumo[];
    yaAgregadas: LineaInsumo[];
    existe: boolean;
    falla: Error | null;
  };
}

function armar(
  inicial: { atencion?: Atencion | null; mascota?: Mascota | null; sinEsquema?: boolean } = {},
): Armado {
  const log: string[] = [];
  const profundidad = { valor: 0, farmaciaDentro: [] as boolean[] };
  const atencion = { actual: inicial.atencion === undefined ? borrador() : inicial.atencion };
  const bloqueo = { resultado: true };
  const catalogo = { servicios: [servicioDelCatalogo()] };
  const farmacia = {
    productos: [] as ProductoDisponible[],
    error: null as Error | null,
    llamadas: [] as string[],
  };
  const mascotas = {
    actual:
      inicial.mascota === undefined
        ? unaMascota({ id: 'm-1', clinicaId: CLINICA, especieId: ESPECIE_PERRO })
        : inicial.mascota,
    consultas: [] as Array<[string, string]>,
  };
  const esquema = { dosis: [dosis()], consultas: [] as Array<[string, string]> };
  const servicios = { agregadas: [] as LineaServicio[], existe: true, falla: null as Error | null };
  const insumos = {
    agregadas: [] as LineaInsumo[],
    yaAgregadas: [] as LineaInsumo[],
    existe: true,
    falla: null as Error | null,
  };
  let n = 0;

  const transaccion = {
    async ejecutar<T>(trabajo: (tx: ContextoTransaccion) => Promise<T>): Promise<T> {
      log.push('tx:inicio');
      profundidad.valor += 1;
      try {
        const resultado = await trabajo({ __tipo: 'ContextoTransaccion' });
        log.push('tx:confirmada');
        return resultado;
      } catch (error) {
        log.push('tx:revertida');
        throw error;
      } finally {
        profundidad.valor -= 1;
      }
    },
  };
  const conTx = (tx?: ContextoTransaccion) => (tx ? 'tx' : 'sin-tx');
  const atenciones = {
    async buscar(clinicaId: string, id: string, tx?: ContextoTransaccion) {
      log.push(`atenciones.buscar(${clinicaId},${id},${conTx(tx)})`);
      const a = atencion.actual;
      return a && a.clinicaId === clinicaId && a.id === id ? a : null;
    },
    async bloquearBorrador(clinicaId: string, id: string, tx: ContextoTransaccion) {
      log.push(`atenciones.bloquearBorrador(${clinicaId},${id},${conTx(tx)})`);
      return bloqueo.resultado;
    },
  };
  const lineasDeServicio = {
    async agregar(linea: LineaServicio, tx?: ContextoTransaccion) {
      log.push(`servicios.agregar(${conTx(tx)})`);
      if (servicios.falla) throw servicios.falla;
      servicios.agregadas.push(linea);
    },
    async eliminar(
      clinicaId: string,
      atencionId: string,
      lineaId: string,
      tx?: ContextoTransaccion,
    ) {
      log.push(`servicios.eliminar(${clinicaId},${atencionId},${lineaId},${conTx(tx)})`);
      return servicios.existe;
    },
  };
  const lineasDeInsumo = {
    async listarPorAtencion(clinicaId: string, atencionId: string, tx?: ContextoTransaccion) {
      log.push(`insumos.listarPorAtencion(${clinicaId},${atencionId},${conTx(tx)})`);
      return insumos.yaAgregadas;
    },
    async agregar(linea: LineaInsumo, tx?: ContextoTransaccion) {
      log.push(`insumos.agregar(${conTx(tx)})`);
      if (insumos.falla) throw insumos.falla;
      insumos.agregadas.push(linea);
    },
    async eliminar(
      clinicaId: string,
      atencionId: string,
      lineaId: string,
      tx?: ContextoTransaccion,
    ) {
      log.push(`insumos.eliminar(${clinicaId},${atencionId},${lineaId},${conTx(tx)})`);
      return insumos.existe;
    },
  };
  const catalogoPort = {
    async buscarNoArchivado(clinicaId: string, servicioId: string, tx?: ContextoTransaccion) {
      log.push(`catalogo.buscarNoArchivado(${clinicaId},${servicioId},${conTx(tx)})`);
      return (
        catalogo.servicios.find((s) => s.clinicaId === clinicaId && s.id === servicioId) ?? null
      );
    },
  };
  const farmaciaPort = {
    async obtenerProducto(productoId: string) {
      log.push(`farmacia.obtenerProducto(${productoId})`);
      farmacia.llamadas.push(productoId);
      profundidad.farmaciaDentro.push(profundidad.valor > 0);
      if (farmacia.error) throw farmacia.error;
      const p = farmacia.productos.find((x) => x.productoId === productoId);
      if (!p) throw new ProductoNoEncontradoError();
      return p;
    },
  };
  const mascotasPort = {
    async buscar(clinicaId: string, mascotaId: string) {
      log.push(`mascotas.buscar(${clinicaId},${mascotaId})`);
      mascotas.consultas.push([clinicaId, mascotaId]);
      return mascotas.actual;
    },
  };
  const dosisDelEsquema = new DosisDelEsquema(
    {
      async buscarPorEspecie(clinicaId: string, especieId: string) {
        log.push(`esquema.buscarPorEspecie(${clinicaId},${especieId})`);
        esquema.consultas.push([clinicaId, especieId]);
        if (inicial.sinEsquema) return null;
        return {
          id: ESQUEMA,
          clinicaId,
          especieId,
          nombre: 'Esquema',
          version: 1,
          actualizadoEn: AHORA,
        };
      },
    } as never,
    {
      async listar(clinicaId: string, esquemaId: string) {
        log.push(`esquema.listarDosis(${clinicaId},${esquemaId})`);
        return esquema.dosis;
      },
    } as never,
  );

  const servicio = new RegistrarServiciosEInsumosAplicadosService(
    transaccion,
    atenciones as never,
    lineasDeServicio as never,
    lineasDeInsumo as never,
    catalogoPort as never,
    farmaciaPort as never,
    mascotasPort as never,
    dosisDelEsquema,
    { nuevoId: () => `linea-${++n}` },
    new RelojFijo(AHORA),
  );
  return {
    servicio,
    log,
    profundidad,
    atencion,
    bloqueo,
    catalogo,
    farmacia,
    mascotas,
    esquema,
    servicios,
    insumos,
  };
}

/** El error que lanza `trabajo` (y falla la prueba si no lanza ninguno). */
async function errorDe(trabajo: Promise<unknown>): Promise<ErrorDominio> {
  try {
    await trabajo;
  } catch (error) {
    expect(error).toBeInstanceOf(ErrorDominio);
    return error as ErrorDominio;
  }
  throw new Error('La operación debía fallar y no falló');
}

describe('errores del plan de servicios e insumos', () => {
  const servicio = { servicioId: SERVICIO_ID, cantidad: 1 };
  const vacuna = producto(productoVacuna());
  const insumo = { productoId: vacuna.productoId, loteId: LOTE_VACUNA, cantidad: '1' };

  it.each([
    {
      clase: AtencionNoEditableError,
      codigo: 'ATENCION_NO_EDITABLE',
      http: 409,
      mensaje: 'La atención ya está finalizada; use una adenda.',
      ejecutar: (a: Armado) => {
        a.atencion.actual = finalizada();
        return a.servicio.agregarServicio(actor(), ATENCION, servicio);
      },
    },
    {
      clase: DosisNoCorrespondeError,
      codigo: 'DOSIS_NO_CORRESPONDE',
      http: 409,
      mensaje: 'La dosis no pertenece al esquema de la especie de la mascota.',
      ejecutar: (a: Armado) =>
        a.servicio.agregarInsumo(actor(), ATENCION, { ...insumo, dosisCodigo: 'TRIPLE_FELINA' }),
    },
    {
      clase: DosisRequeridaError,
      codigo: 'DOSIS_REQUERIDA',
      http: 400,
      mensaje: 'Una vacuna necesita la dosis del esquema que se aplica.',
      ejecutar: (a: Armado) => a.servicio.agregarInsumo(actor(), ATENCION, insumo),
    },
    {
      clase: DependenciaNoDisponibleError,
      codigo: 'FARMACIA_NO_DISPONIBLE',
      http: 424,
      mensaje: 'Farmacia no respondió a tiempo. Intente de nuevo en unos segundos.',
      ejecutar: (a: Armado) => {
        a.farmacia.error = new DependenciaNoDisponibleError('FARMACIA_NO_DISPONIBLE');
        return a.servicio.agregarInsumo(actor(), ATENCION, insumo);
      },
    },
    {
      clase: LineaNoEncontradaError,
      codigo: 'LINEA_NO_ENCONTRADA',
      http: 404,
      mensaje: 'La línea no existe en la atención.',
      ejecutar: (a: Armado) => {
        a.insumos.existe = false;
        return a.servicio.quitarInsumo(actor(), ATENCION, 'l-9');
      },
    },
    {
      clase: LoteNoValidoError,
      codigo: 'LOTE_NO_VALIDO',
      http: 409,
      mensaje: 'El lote no pertenece al producto, no está en la sede o está vencido.',
      ejecutar: (a: Armado) =>
        a.servicio.agregarInsumo(actor(), ATENCION, {
          ...insumo,
          loteId: 'd9999999-9999-4999-8999-999999999999',
          dosisCodigo: 'RABIA',
        }),
    },
    {
      clase: NoEsAutorError,
      codigo: 'NO_ES_AUTOR',
      http: 403,
      mensaje: 'Solo el veterinario que inició la atención puede editarla o finalizarla.',
      ejecutar: (a: Armado) =>
        a.servicio.agregarServicio(actor({ usuarioId: 'v-9' }), ATENCION, servicio),
    },
    {
      clase: ProductoNoEncontradoError,
      codigo: 'PRODUCTO_NO_ENCONTRADO',
      http: 404,
      mensaje: 'El producto no existe en Farmacia.',
      ejecutar: (a: Armado) => {
        a.farmacia.productos = [];
        return a.servicio.agregarInsumo(actor(), ATENCION, insumo);
      },
    },
    {
      clase: ProximaDosisInvalidaError,
      codigo: 'PROXIMA_DOSIS_INVALIDA',
      http: 400,
      mensaje: 'La próxima dosis debe ser posterior a hoy.',
      ejecutar: (a: Armado) =>
        a.servicio.agregarInsumo(actor(), ATENCION, {
          ...insumo,
          dosisCodigo: 'RABIA',
          proximaDosisFecha: HOY,
        }),
    },
    {
      clase: ServicioNoEncontradoError,
      codigo: 'SERVICIO_NO_ENCONTRADO',
      http: 404,
      mensaje: 'El servicio no existe o está archivado.',
      ejecutar: (a: Armado) => {
        a.catalogo.servicios = [];
        return a.servicio.agregarServicio(actor(), ATENCION, servicio);
      },
    },
  ])(
    '$codigo conserva la clase, el código, el estado HTTP y el mensaje',
    async ({ clase, codigo, http, mensaje, ejecutar }) => {
      const a = armar();
      a.farmacia.productos = [vacuna];
      const error = await errorDe(ejecutar(a));
      expect(error).toBeInstanceOf(clase);
      expect(error).toMatchObject({ codigo, http, message: mensaje });
    },
  );
});

describe('agregarServicio (FR-001)', () => {
  const comando = { servicioId: SERVICIO_ID, cantidad: 2 };

  it('agrega la línea con una copia del catálogo y SIN precio (se congela al finalizar, BR-002)', async () => {
    const a = armar();
    const resultado = await a.servicio.agregarServicio(actor(), ATENCION, comando);
    expect(resultado).toEqual({ lineaId: 'linea-1' });
    expect(a.servicios.agregadas).toHaveLength(1);
    expect(a.servicios.agregadas[0]).toMatchObject({
      id: 'linea-1',
      clinicaId: CLINICA,
      atencionId: ATENCION,
      servicioId: SERVICIO_ID,
      codigo: 'CON-001',
      nombre: 'Consulta general',
      categoriaServicio: 'CONSULTA',
      cantidad: 2,
      precioBase: null,
      categoriaImpuesto: 'EXENTO',
      requiereConsentimiento: true,
    });
  });

  it('cada línea lleva su propio lineaId (BR-001): dos altas del mismo servicio dan dos ids distintos', async () => {
    const a = armar();
    const uno = await a.servicio.agregarServicio(actor(), ATENCION, comando);
    const dos = await a.servicio.agregarServicio(actor(), ATENCION, comando);
    expect(uno.lineaId).not.toBe(dos.lineaId);
    expect(a.servicios.agregadas.map((l) => l.id)).toEqual([uno.lineaId, dos.lineaId]);
  });

  it('todo ocurre en UNA transacción y en este orden: atención, servicio, mascota (para el tope), bloqueo del borrador, escritura', async () => {
    const a = armar();
    await a.servicio.agregarServicio(actor(), ATENCION, comando);
    expect(a.log).toEqual([
      'tx:inicio',
      `atenciones.buscar(${CLINICA},${ATENCION},tx)`,
      `catalogo.buscarNoArchivado(${CLINICA},${SERVICIO_ID},tx)`,
      'mascotas.buscar(c-1,m-1)',
      `atenciones.bloquearBorrador(${CLINICA},${ATENCION},tx)`,
      'servicios.agregar(tx)',
      'tx:confirmada',
    ]);
  });

  it('un usuario sin clínica en el token es PROHIBIDO y no toca ningún puerto', async () => {
    const a = armar();
    const error = await errorDe(
      a.servicio.agregarServicio(actor({ clinicaId: null }), ATENCION, comando),
    );
    expect(error).toBeInstanceOf(ProhibidoError);
    expect(a.log).toEqual([]);
  });

  it('busca siempre con la clínica del token: una atención de otra clínica es ATENCION_NO_ENCONTRADA', async () => {
    const a = armar();
    const error = await errorDe(
      a.servicio.agregarServicio(actor({ clinicaId: OTRA_CLINICA }), ATENCION, comando),
    );
    expect(error).toBeInstanceOf(AtencionNoEncontradaError);
    expect(a.log).toContain(`atenciones.buscar(${OTRA_CLINICA},${ATENCION},tx)`);
    expect(a.servicios.agregadas).toEqual([]);
  });

  it('orden de los errores: no existe, finalizada, de otro autor y, al final, los datos', async () => {
    const malo = { servicioId: 'no-es-uuid', cantidad: 0 };
    // 1. No existe: gana sobre los datos inválidos.
    const noExiste = armar({ atencion: null });
    expect(
      await errorDe(noExiste.servicio.agregarServicio(actor(), ATENCION, malo)),
    ).toBeInstanceOf(AtencionNoEncontradaError);
    // 2. Finalizada y de otro autor: gana «no editable» sobre «no es autor» y sobre los datos.
    const cerrada = armar({ atencion: finalizada() });
    expect(
      await errorDe(cerrada.servicio.agregarServicio(actor({ usuarioId: 'v-9' }), ATENCION, malo)),
    ).toBeInstanceOf(AtencionNoEditableError);
    // 3. Borrador de otro autor: gana «no es autor» sobre los datos.
    const ajena = armar();
    expect(
      await errorDe(ajena.servicio.agregarServicio(actor({ usuarioId: 'v-9' }), ATENCION, malo)),
    ).toBeInstanceOf(NoEsAutorError);
    // 4. Borrador propio: ahora sí, los datos (y no se consulta el catálogo).
    const propia = armar();
    const invalido = await errorDe(propia.servicio.agregarServicio(actor(), ATENCION, malo));
    expect(invalido).toBeInstanceOf(DatosInvalidosError);
    expect(invalido.detalles?.map((d) => d.campo)).toEqual(['servicioId', 'cantidad']);
    expect(propia.log.some((l) => l.startsWith('catalogo.'))).toBe(false);
    for (const caso of [noExiste, cerrada, ajena, propia])
      expect(caso.servicios.agregadas).toEqual([]);
  });

  it('un servicio archivado o que no existe es SERVICIO_NO_ENCONTRADO y no se escribe nada', async () => {
    const a = armar();
    a.catalogo.servicios = [];
    const error = await errorDe(a.servicio.agregarServicio(actor(), ATENCION, comando));
    expect(error).toBeInstanceOf(ServicioNoEncontradoError);
    expect(a.servicios.agregadas).toEqual([]);
    expect(a.log).not.toContain('servicios.agregar(tx)');
    expect(a.log.at(-1)).toBe('tx:revertida');
  });

  it('si la atención se finalizó mientras tanto (bloqueo perdido) es ATENCION_NO_EDITABLE y no se escribe', async () => {
    const a = armar();
    a.bloqueo.resultado = false;
    const error = await errorDe(a.servicio.agregarServicio(actor(), ATENCION, comando));
    expect(error).toBeInstanceOf(AtencionNoEditableError);
    expect(a.servicios.agregadas).toEqual([]);
    expect(a.log).not.toContain('servicios.agregar(tx)');
  });

  it('si la escritura falla, la transacción se revierte y el error sale tal cual', async () => {
    const a = armar();
    a.servicios.falla = new Error('la base se cayó');
    await expect(a.servicio.agregarServicio(actor(), ATENCION, comando)).rejects.toThrow(
      'la base se cayó',
    );
    expect(a.log.at(-1)).toBe('tx:revertida');
  });
});

describe('quitarServicio (FR-001)', () => {
  it('quita la línea de esa atención y clínica, tras el bloqueo del borrador', async () => {
    const a = armar();
    await a.servicio.quitarServicio(actor(), ATENCION, 'l-9');
    expect(a.log).toEqual([
      'tx:inicio',
      `atenciones.buscar(${CLINICA},${ATENCION},tx)`,
      `atenciones.bloquearBorrador(${CLINICA},${ATENCION},tx)`,
      `servicios.eliminar(${CLINICA},${ATENCION},l-9,tx)`,
      'tx:confirmada',
    ]);
  });

  it('una línea que no está (o ya se quitó) es LINEA_NO_ENCONTRADA', async () => {
    const a = armar();
    a.servicios.existe = false;
    expect(await errorDe(a.servicio.quitarServicio(actor(), ATENCION, 'l-9'))).toBeInstanceOf(
      LineaNoEncontradaError,
    );
    expect(a.log.at(-1)).toBe('tx:revertida');
  });

  it.each([
    ['no existe', () => armar({ atencion: null }), actor(), AtencionNoEncontradaError],
    ['está finalizada', () => armar({ atencion: finalizada() }), actor(), AtencionNoEditableError],
    ['es de otro autor', () => armar(), actor({ usuarioId: 'v-9' }), NoEsAutorError],
  ])('si la atención %s, no quita nada', async (_caso, crear, usuario, esperado) => {
    const a = crear();
    expect(await errorDe(a.servicio.quitarServicio(usuario, ATENCION, 'l-9'))).toBeInstanceOf(
      esperado,
    );
    expect(a.log.some((l) => l.startsWith('servicios.eliminar'))).toBe(false);
  });

  it('con el bloqueo perdido es ATENCION_NO_EDITABLE y no quita nada; sin clínica es PROHIBIDO', async () => {
    const a = armar();
    a.bloqueo.resultado = false;
    expect(await errorDe(a.servicio.quitarServicio(actor(), ATENCION, 'l-9'))).toBeInstanceOf(
      AtencionNoEditableError,
    );
    expect(a.log.some((l) => l.startsWith('servicios.eliminar'))).toBe(false);
    const b = armar();
    expect(
      await errorDe(b.servicio.quitarServicio(actor({ clinicaId: null }), ATENCION, 'l-9')),
    ).toBeInstanceOf(ProhibidoError);
    expect(b.log).toEqual([]);
  });
});

describe('agregarInsumo (FR-002, FR-003, FR-004, FR-006)', () => {
  const ampolla = (cambios: Record<string, unknown> = {}) =>
    producto({
      ...productoVacuna(),
      productoId: 'a4444444-4444-4444-8444-444444444444',
      codigo: 'MED-MEL-2',
      nombre: 'Meloxicam inyectable 2 ml',
      presentacion: 'Ampolla',
      categoria: 'MEDICAMENTO',
      unidad: 'AMPOLLA',
      facturableEnAtencion: true,
      precioBase: '18000',
      categoriaImpuesto: 'EXCLUIDO',
      existenciaSede: '10.00',
      lotes: [
        {
          loteId: 'c1111111-1111-4111-8111-111111111111',
          codigoLote: 'L2309A',
          fechaVencimiento: '2026-12-01',
          cantidadDisponible: '10.00',
        },
        {
          loteId: 'c2222222-2222-4222-8222-222222222222',
          codigoLote: 'L2308Z',
          fechaVencimiento: '2026-11-30',
          cantidadDisponible: '5.00',
        },
      ],
      ...cambios,
    });
  const LOTE_VIGENTE = 'c1111111-1111-4111-8111-111111111111';
  const LOTE_VENCIDO_AYER = 'c2222222-2222-4222-8222-222222222222';
  const vacuna = (cambios: Record<string, unknown> = {}) =>
    producto({ ...productoVacuna(), ...cambios });
  const jeringa = (cambios: Record<string, unknown> = {}) =>
    producto({ ...productoJeringa(), ...cambios });

  describe('la copia de lo que informó Farmacia (FR-003)', () => {
    it('la línea copia nombre, lote, unidad, categoría, facturable, precio e impuesto de M4', async () => {
      const a = armar();
      const p = ampolla();
      a.farmacia.productos = [p];
      const resultado = await a.servicio.agregarInsumo(actor(), ATENCION, {
        productoId: p.productoId,
        loteId: LOTE_VIGENTE,
        cantidad: '1',
      });
      expect(resultado).toEqual({ lineaId: 'linea-1' });
      expect(a.insumos.agregadas).toHaveLength(1);
      expect(a.insumos.agregadas[0]).toMatchObject({
        id: 'linea-1',
        clinicaId: CLINICA,
        atencionId: ATENCION,
        productoId: p.productoId,
        loteId: LOTE_VIGENTE,
        codigoLote: 'L2309A',
        nombre: 'Meloxicam inyectable 2 ml',
        categoriaProducto: 'MEDICAMENTO',
        unidad: 'AMPOLLA',
        cantidad: '1.00',
        facturable: true,
        precioBase: '18000.00',
        categoriaImpuesto: 'EXCLUIDO',
        dosisCodigo: null,
        proximaDosisFecha: null,
      });
    });

    it('un insumo no facturable se guarda igual, con facturable false', async () => {
      const a = armar();
      const j = jeringa();
      a.farmacia.productos = [j];
      await a.servicio.agregarInsumo(actor(), ATENCION, {
        productoId: j.productoId,
        cantidad: '2',
      });
      expect(a.insumos.agregadas[0]).toMatchObject({ facturable: false, cantidad: '2.00' });
    });
  });

  describe('orden de los errores y de las llamadas', () => {
    it('Farmacia se consulta FUERA de la transacción y una sola vez; la transacción va después', async () => {
      const a = armar();
      const p = ampolla();
      a.farmacia.productos = [p];
      await a.servicio.agregarInsumo(actor(), ATENCION, {
        productoId: p.productoId,
        loteId: LOTE_VIGENTE,
        cantidad: '1',
      });
      expect(a.farmacia.llamadas).toEqual([p.productoId]);
      expect(a.profundidad.farmaciaDentro).toEqual([false]);
      expect(a.log).toEqual([
        `atenciones.buscar(${CLINICA},${ATENCION},sin-tx)`,
        `farmacia.obtenerProducto(${p.productoId})`,
        'tx:inicio',
        `atenciones.buscar(${CLINICA},${ATENCION},tx)`,
        `atenciones.bloquearBorrador(${CLINICA},${ATENCION},tx)`,
        `insumos.listarPorAtencion(${CLINICA},${ATENCION},tx)`,
        'insumos.agregar(tx)',
        'tx:confirmada',
      ]);
    });

    it('antes de molestar a Farmacia: la atención debe existir, ser borrador y ser del autor, y los datos ser válidos', async () => {
      const p = ampolla();
      const bueno = { productoId: p.productoId, loteId: LOTE_VIGENTE, cantidad: '1' };
      const malo = { productoId: 'x', cantidad: '0' };
      const casos: Array<[Armado, UsuarioAutenticado, unknown, new () => Error]> = [
        [armar({ atencion: null }), actor(), malo, AtencionNoEncontradaError],
        [
          armar({ atencion: finalizada() }),
          actor({ usuarioId: 'v-9' }),
          malo,
          AtencionNoEditableError,
        ],
        [armar(), actor({ usuarioId: 'v-9' }), malo, NoEsAutorError],
        [armar(), actor(), malo, DatosInvalidosError],
        [armar({ atencion: finalizada() }), actor(), bueno, AtencionNoEditableError],
      ];
      for (const [a, usuario, comando, esperado] of casos) {
        a.farmacia.productos = [p];
        const error = await errorDe(
          a.servicio.agregarInsumo(
            usuario,
            ATENCION,
            comando as { productoId: unknown; cantidad: unknown },
          ),
        );
        expect(error).toBeInstanceOf(esperado);
        expect(a.farmacia.llamadas).toEqual([]);
        expect(a.log.includes('tx:inicio')).toBe(false);
        expect(a.insumos.agregadas).toEqual([]);
      }
    });

    it('un usuario sin clínica es PROHIBIDO y no toca ningún puerto', async () => {
      const a = armar();
      expect(
        await errorDe(
          a.servicio.agregarInsumo(actor({ clinicaId: null }), ATENCION, {
            productoId: 'a4444444-4444-4444-8444-444444444444',
            cantidad: '1',
          }),
        ),
      ).toBeInstanceOf(ProhibidoError);
      expect(a.log).toEqual([]);
    });

    it('los datos inválidos reúnen todos los problemas (producto, cantidad y fecha) y no llaman a Farmacia', async () => {
      const a = armar();
      const error = await errorDe(
        a.servicio.agregarInsumo(actor(), ATENCION, {
          productoId: 'x',
          cantidad: '1.234',
          proximaDosisFecha: '2027-13-01',
        }),
      );
      expect(error).toBeInstanceOf(DatosInvalidosError);
      expect(error.detalles?.map((d) => d.campo)).toEqual([
        'productoId',
        'cantidad',
        'proximaDosisFecha',
      ]);
      expect(a.farmacia.llamadas).toEqual([]);
    });

    it('un producto que Farmacia no conoce es PRODUCTO_NO_ENCONTRADO y no abre transacción', async () => {
      const a = armar();
      const error = await errorDe(
        a.servicio.agregarInsumo(actor(), ATENCION, {
          productoId: 'a9999999-9999-4999-8999-999999999999',
          cantidad: '1',
        }),
      );
      expect(error).toBeInstanceOf(ProductoNoEncontradoError);
      expect(a.log.includes('tx:inicio')).toBe(false);
    });

    it('si Farmacia no responde (424), el error sale tal cual, sin transacción ni línea; los servicios siguen', async () => {
      const a = armar();
      const p = ampolla();
      a.farmacia.productos = [p];
      a.farmacia.error = new DependenciaNoDisponibleError('FARMACIA_NO_DISPONIBLE');
      const error = await errorDe(
        a.servicio.agregarInsumo(actor(), ATENCION, {
          productoId: p.productoId,
          loteId: LOTE_VIGENTE,
          cantidad: '1',
        }),
      );
      expect(error.codigo).toBe('FARMACIA_NO_DISPONIBLE');
      expect(a.log.includes('tx:inicio')).toBe(false);
      expect(a.insumos.agregadas).toEqual([]);
      // Caso límite de la spec: los servicios se guardan igual con Farmacia caída.
      await a.servicio.agregarServicio(actor(), ATENCION, { servicioId: SERVICIO_ID, cantidad: 1 });
      expect(a.servicios.agregadas).toHaveLength(1);
    });

    it('si la atención se finalizó mientras se consultaba a Farmacia (bloqueo perdido), es ATENCION_NO_EDITABLE y no se escribe', async () => {
      const a = armar();
      const p = ampolla();
      a.farmacia.productos = [p];
      a.bloqueo.resultado = false;
      const error = await errorDe(
        a.servicio.agregarInsumo(actor(), ATENCION, {
          productoId: p.productoId,
          loteId: LOTE_VIGENTE,
          cantidad: '1',
        }),
      );
      expect(error).toBeInstanceOf(AtencionNoEditableError);
      expect(a.insumos.agregadas).toEqual([]);
      expect(a.log.at(-1)).toBe('tx:revertida');
    });
  });

  describe('el lote (FR-002)', () => {
    it('un lote vencido ayer es LOTE_NO_VALIDO; el que vence hoy (fecha de la clínica, no UTC) se acepta', async () => {
      const a = armar();
      const p = ampolla();
      a.farmacia.productos = [p];
      expect(
        await errorDe(
          a.servicio.agregarInsumo(actor(), ATENCION, {
            productoId: p.productoId,
            loteId: LOTE_VENCIDO_AYER,
            cantidad: '1',
          }),
        ),
      ).toBeInstanceOf(LoteNoValidoError);
      expect(a.insumos.agregadas).toEqual([]);
      // El lote vigente vence el 2026-12-01: en UTC ya sería el 12-02 (vencido), en Bogotá aún es hoy.
      await a.servicio.agregarInsumo(actor(), ATENCION, {
        productoId: p.productoId,
        loteId: LOTE_VIGENTE,
        cantidad: '1',
      });
      expect(a.insumos.agregadas).toHaveLength(1);
    });

    it('un lote que no es del producto o no está en la sede es LOTE_NO_VALIDO', async () => {
      const a = armar();
      const p = ampolla();
      a.farmacia.productos = [p];
      expect(
        await errorDe(
          a.servicio.agregarInsumo(actor(), ATENCION, {
            productoId: p.productoId,
            loteId: 'd9999999-9999-4999-8999-999999999999',
            cantidad: '1',
          }),
        ),
      ).toBeInstanceOf(LoteNoValidoError);
    });

    it('un producto que maneja lote exige elegirlo (DATOS_INVALIDOS, campo loteId)', async () => {
      const a = armar();
      const p = ampolla();
      a.farmacia.productos = [p];
      const error = await errorDe(
        a.servicio.agregarInsumo(actor(), ATENCION, { productoId: p.productoId, cantidad: '1' }),
      );
      expect(error).toBeInstanceOf(DatosInvalidosError);
      expect(error.detalles?.[0].campo).toBe('loteId');
    });

    it('un producto sin manejo de lote se agrega sin lote (loteId y codigoLote nulos) y rechaza un loteId', async () => {
      const a = armar();
      const j = jeringa();
      a.farmacia.productos = [j];
      await a.servicio.agregarInsumo(actor(), ATENCION, {
        productoId: j.productoId,
        cantidad: '1',
      });
      expect(a.insumos.agregadas[0]).toMatchObject({ loteId: null, codigoLote: null });
      const error = await errorDe(
        a.servicio.agregarInsumo(actor(), ATENCION, {
          productoId: j.productoId,
          loteId: LOTE_VIGENTE,
          cantidad: '1',
        }),
      );
      expect(error).toBeInstanceOf(DatosInvalidosError);
      expect(error.detalles?.[0].campo).toBe('loteId');
      expect(a.insumos.agregadas).toHaveLength(1);
    });
  });

  describe('existencia insuficiente: advierte y no bloquea (FR-006)', () => {
    it('un lote agotado se acepta con la advertencia EXISTENCIA_INSUFICIENTE', async () => {
      const a = armar();
      const v = vacuna({
        lotes: [
          {
            loteId: LOTE_AGOTADO,
            codigoLote: 'L-2027-001',
            fechaVencimiento: '2027-01-15',
            cantidadDisponible: '0.00',
          },
        ],
      });
      a.farmacia.productos = [v];
      const resultado = await a.servicio.agregarInsumo(actor(), ATENCION, {
        productoId: v.productoId,
        loteId: LOTE_AGOTADO,
        cantidad: '1',
        dosisCodigo: 'RABIA',
      });
      expect(resultado.advertencias).toEqual(['EXISTENCIA_INSUFICIENTE']);
      expect(a.insumos.agregadas).toHaveLength(1);
    });

    it('suma lo ya agregado del MISMO lote en la atención (4 disponibles: 3 ya agregados + 2 avisa; + 1 no)', async () => {
      const p = ampolla({
        lotes: [
          {
            loteId: LOTE_VIGENTE,
            codigoLote: 'L2309A',
            fechaVencimiento: '2026-12-01',
            cantidadDisponible: '4.00',
          },
          {
            loteId: 'c3333333-3333-4333-8333-333333333333',
            codigoLote: 'OTRO',
            fechaVencimiento: '2027-12-01',
            cantidadDisponible: '4.00',
          },
        ],
      });
      const previas = [
        unaLineaDeInsumo({
          id: 'p-1',
          productoId: p.productoId,
          loteId: LOTE_VIGENTE,
          cantidad: '2.00',
        }),
        unaLineaDeInsumo({
          id: 'p-2',
          productoId: p.productoId,
          loteId: LOTE_VIGENTE,
          cantidad: '1.00',
        }),
        // Otro lote del mismo producto: no cuenta para el lote elegido.
        unaLineaDeInsumo({
          id: 'p-3',
          productoId: p.productoId,
          loteId: 'c3333333-3333-4333-8333-333333333333',
          cantidad: '9.00',
        }),
      ];
      const con2 = armar();
      con2.farmacia.productos = [p];
      con2.insumos.yaAgregadas = previas;
      const r2 = await con2.servicio.agregarInsumo(actor(), ATENCION, {
        productoId: p.productoId,
        loteId: LOTE_VIGENTE,
        cantidad: '2',
      });
      expect(r2.advertencias).toEqual(['EXISTENCIA_INSUFICIENTE']);
      const con1 = armar();
      con1.farmacia.productos = [p];
      con1.insumos.yaAgregadas = previas;
      const r1 = await con1.servicio.agregarInsumo(actor(), ATENCION, {
        productoId: p.productoId,
        loteId: LOTE_VIGENTE,
        cantidad: '1',
      });
      expect(r1.advertencias).toBeUndefined();
      expect(r1).toEqual({ lineaId: 'linea-1' });
    });

    it('suma el mismo lote sin distinguir mayúsculas en el loteId', async () => {
      const a = armar();
      const p = ampolla();
      a.farmacia.productos = [p];
      a.insumos.yaAgregadas = [
        unaLineaDeInsumo({
          productoId: p.productoId,
          loteId: LOTE_VIGENTE.toUpperCase(),
          cantidad: '9.00',
        }),
      ];
      // Hay 10 disponibles. Solo se supera el límite al sumar las 9 ampollas anteriores.
      const resultado = await a.servicio.agregarInsumo(actor(), ATENCION, {
        productoId: p.productoId,
        loteId: LOTE_VIGENTE,
        cantidad: '2',
      });
      expect(resultado.advertencias).toEqual(['EXISTENCIA_INSUFICIENTE']);
    });

    it('sin lote compara la existencia de la sede con lo ya agregado de ese producto sin lote', async () => {
      const j = jeringa({ existenciaSede: '3.00' });
      const ya = [
        unaLineaDeInsumo({
          id: 'p-1',
          productoId: j.productoId,
          loteId: null,
          codigoLote: null,
          cantidad: '2.00',
        }),
        // Otro producto sin lote: no cuenta.
        unaLineaDeInsumo({
          id: 'p-2',
          productoId: 'bb22cc33-dd44-4e55-8f66-a0b1c2d3e4f5',
          loteId: null,
          codigoLote: null,
          cantidad: '50.00',
        }),
      ];
      const sobra = armar();
      sobra.farmacia.productos = [j];
      sobra.insumos.yaAgregadas = ya;
      expect(
        (
          await sobra.servicio.agregarInsumo(actor(), ATENCION, {
            productoId: j.productoId,
            cantidad: '2',
          })
        ).advertencias,
      ).toEqual(['EXISTENCIA_INSUFICIENTE']);
      const alcanza = armar();
      alcanza.farmacia.productos = [j];
      alcanza.insumos.yaAgregadas = ya;
      expect(
        (
          await alcanza.servicio.agregarInsumo(actor(), ATENCION, {
            productoId: j.productoId,
            cantidad: '1',
          })
        ).advertencias,
      ).toBeUndefined();
    });
  });

  describe('vacunas y dosis (FR-004, BR-002)', () => {
    const pedidoVacuna = (extra: Record<string, unknown> = {}) => ({
      productoId: vacuna().productoId,
      loteId: LOTE_VACUNA,
      cantidad: '1',
      ...extra,
    });

    it('con la dosis del esquema propone la próxima: hoy (fecha de la clínica) + intervalo, y la guarda en la línea', async () => {
      const a = armar();
      a.farmacia.productos = [vacuna()];
      const resultado = await a.servicio.agregarInsumo(
        actor(),
        ATENCION,
        pedidoVacuna({ dosisCodigo: 'RABIA' }),
      );
      expect(resultado).toEqual({ lineaId: 'linea-1', proximaDosisFecha: '2027-12-01' });
      expect(a.insumos.agregadas[0]).toMatchObject({
        dosisCodigo: 'RABIA',
        proximaDosisFecha: '2027-12-01',
        loteId: LOTE_VACUNA,
        codigoLote: 'L-2027-003',
      });
    });

    it('el veterinario puede ajustar la próxima dosis a una fecha posterior a hoy', async () => {
      const a = armar();
      a.farmacia.productos = [vacuna()];
      const resultado = await a.servicio.agregarInsumo(
        actor(),
        ATENCION,
        pedidoVacuna({ dosisCodigo: 'RABIA', proximaDosisFecha: '2027-01-15' }),
      );
      expect(resultado.proximaDosisFecha).toBe('2027-01-15');
      expect(a.insumos.agregadas[0].proximaDosisFecha).toBe('2027-01-15');
    });

    it.each([
      ['hoy', HOY],
      ['ayer', '2026-11-30'],
    ])('una próxima dosis que cae %s es PROXIMA_DOSIS_INVALIDA', async (_cuando, fecha) => {
      const a = armar();
      a.farmacia.productos = [vacuna()];
      expect(
        await errorDe(
          a.servicio.agregarInsumo(
            actor(),
            ATENCION,
            pedidoVacuna({ dosisCodigo: 'RABIA', proximaDosisFecha: fecha }),
          ),
        ),
      ).toBeInstanceOf(ProximaDosisInvalidaError);
      expect(a.insumos.agregadas).toEqual([]);
    });

    it('una dosis sin intervalo (la última del esquema) no propone próxima dosis: queda nula pero viaja en la respuesta', async () => {
      const a = armar();
      a.farmacia.productos = [vacuna()];
      a.esquema.dosis = [dosis({ intervaloDias: null })];
      const resultado = await a.servicio.agregarInsumo(
        actor(),
        ATENCION,
        pedidoVacuna({ dosisCodigo: 'RABIA' }),
      );
      expect(resultado).toEqual({ lineaId: 'linea-1', proximaDosisFecha: null });
      expect(a.insumos.agregadas[0].proximaDosisFecha).toBeNull();
    });

    it('una vacuna sin dosis es DOSIS_REQUERIDA', async () => {
      const a = armar();
      a.farmacia.productos = [vacuna()];
      expect(
        await errorDe(a.servicio.agregarInsumo(actor(), ATENCION, pedidoVacuna())),
      ).toBeInstanceOf(DosisRequeridaError);
      expect(a.insumos.agregadas).toEqual([]);
    });

    it('una dosis que no es del esquema de la especie de la mascota (o está retirada, o no hay esquema) es DOSIS_NO_CORRESPONDE', async () => {
      const otraEspecie = armar();
      otraEspecie.farmacia.productos = [vacuna()];
      otraEspecie.esquema.dosis = [dosis({ dosisCodigo: 'TRIPLE_FELINA' })];
      expect(
        await errorDe(
          otraEspecie.servicio.agregarInsumo(
            actor(),
            ATENCION,
            pedidoVacuna({ dosisCodigo: 'RABIA' }),
          ),
        ),
      ).toBeInstanceOf(DosisNoCorrespondeError);

      const retirada = armar();
      retirada.farmacia.productos = [vacuna()];
      retirada.esquema.dosis = [dosis({ activa: false })];
      expect(
        await errorDe(
          retirada.servicio.agregarInsumo(
            actor(),
            ATENCION,
            pedidoVacuna({ dosisCodigo: 'RABIA' }),
          ),
        ),
      ).toBeInstanceOf(DosisNoCorrespondeError);

      const sinEsquema = armar({ sinEsquema: true });
      sinEsquema.farmacia.productos = [vacuna()];
      expect(
        await errorDe(
          sinEsquema.servicio.agregarInsumo(
            actor(),
            ATENCION,
            pedidoVacuna({ dosisCodigo: 'RABIA' }),
          ),
        ),
      ).toBeInstanceOf(DosisNoCorrespondeError);
      for (const caso of [otraEspecie, retirada, sinEsquema]) {
        expect(caso.insumos.agregadas).toEqual([]);
      }
    });

    it('busca el esquema con la clínica del token y la especie de LA MASCOTA de la atención', async () => {
      const a = armar();
      a.farmacia.productos = [vacuna()];
      await a.servicio.agregarInsumo(actor(), ATENCION, pedidoVacuna({ dosisCodigo: 'RABIA' }));
      expect(a.mascotas.consultas).toEqual([[CLINICA, 'm-1']]);
      expect(a.esquema.consultas).toEqual([[CLINICA, ESPECIE_PERRO]]);
      expect(a.log).toContain(`esquema.listarDosis(${CLINICA},${ESQUEMA})`);
    });

    it('si la mascota de la atención ya no existe es MASCOTA_NO_ENCONTRADA y no se guarda la vacuna', async () => {
      const a = armar({ mascota: null });
      a.farmacia.productos = [vacuna()];
      expect(
        await errorDe(
          a.servicio.agregarInsumo(actor(), ATENCION, pedidoVacuna({ dosisCodigo: 'RABIA' })),
        ),
      ).toBeInstanceOf(MascotaNoEncontradaError);
      expect(a.insumos.agregadas).toEqual([]);
    });

    it('un producto que NO es vacuna no consulta mascota ni esquema y rechaza dosis y próxima dosis', async () => {
      const a = armar();
      const p = ampolla();
      a.farmacia.productos = [p];
      await a.servicio.agregarInsumo(actor(), ATENCION, {
        productoId: p.productoId,
        loteId: LOTE_VIGENTE,
        cantidad: '1',
      });
      expect(a.mascotas.consultas).toEqual([]);
      expect(a.esquema.consultas).toEqual([]);
      const b = armar();
      b.farmacia.productos = [p];
      const error = await errorDe(
        b.servicio.agregarInsumo(actor(), ATENCION, {
          productoId: p.productoId,
          loteId: LOTE_VIGENTE,
          cantidad: '1',
          dosisCodigo: 'RABIA',
          proximaDosisFecha: '2027-01-01',
        }),
      );
      expect(error).toBeInstanceOf(DatosInvalidosError);
      expect(error.detalles?.map((d) => d.campo)).toEqual(['dosisCodigo', 'proximaDosisFecha']);
      expect(b.insumos.agregadas).toEqual([]);
    });

    it('una vacuna siempre exige lote, aunque Farmacia la informe sin manejo de lote', async () => {
      const a = armar();
      const v = vacuna({ manejaLote: false, lotes: [] });
      a.farmacia.productos = [v];
      const error = await errorDe(
        a.servicio.agregarInsumo(actor(), ATENCION, {
          productoId: v.productoId,
          cantidad: '1',
          dosisCodigo: 'RABIA',
        }),
      );
      expect(error).toBeInstanceOf(DatosInvalidosError);
      expect(error.detalles?.[0].campo).toBe('loteId');
    });
  });

  it('si la escritura falla, la transacción se revierte y Farmacia no se vuelve a llamar', async () => {
    const a = armar();
    const p = ampolla();
    a.farmacia.productos = [p];
    a.insumos.falla = new Error('la base se cayó');
    await expect(
      a.servicio.agregarInsumo(actor(), ATENCION, {
        productoId: p.productoId,
        loteId: LOTE_VIGENTE,
        cantidad: '1',
      }),
    ).rejects.toThrow('la base se cayó');
    expect(a.farmacia.llamadas).toHaveLength(1);
    expect(a.log.at(-1)).toBe('tx:revertida');
    expect(a.insumos.agregadas).toEqual([]);
  });
});

describe('quitarInsumo (FR-001)', () => {
  it('quita la línea de esa atención y clínica, tras el bloqueo del borrador, sin llamar a Farmacia', async () => {
    const a = armar();
    await a.servicio.quitarInsumo(actor(), ATENCION, 'l-9');
    expect(a.log).toEqual([
      'tx:inicio',
      `atenciones.buscar(${CLINICA},${ATENCION},tx)`,
      `atenciones.bloquearBorrador(${CLINICA},${ATENCION},tx)`,
      `insumos.eliminar(${CLINICA},${ATENCION},l-9,tx)`,
      'tx:confirmada',
    ]);
    expect(a.farmacia.llamadas).toEqual([]);
  });

  it('una línea que no está es LINEA_NO_ENCONTRADA', async () => {
    const a = armar();
    a.insumos.existe = false;
    expect(await errorDe(a.servicio.quitarInsumo(actor(), ATENCION, 'l-9'))).toBeInstanceOf(
      LineaNoEncontradaError,
    );
    expect(a.log.at(-1)).toBe('tx:revertida');
  });

  it.each([
    ['no existe', () => armar({ atencion: null }), actor(), AtencionNoEncontradaError],
    ['está finalizada', () => armar({ atencion: finalizada() }), actor(), AtencionNoEditableError],
    ['es de otro autor', () => armar(), actor({ usuarioId: 'v-9' }), NoEsAutorError],
  ])('si la atención %s, no quita nada', async (_caso, crear, usuario, esperado) => {
    const a = crear();
    expect(await errorDe(a.servicio.quitarInsumo(usuario, ATENCION, 'l-9'))).toBeInstanceOf(
      esperado,
    );
    expect(a.log.some((l) => l.startsWith('insumos.eliminar'))).toBe(false);
  });

  it('con el bloqueo perdido es ATENCION_NO_EDITABLE; sin clínica es PROHIBIDO', async () => {
    const a = armar();
    a.bloqueo.resultado = false;
    expect(await errorDe(a.servicio.quitarInsumo(actor(), ATENCION, 'l-9'))).toBeInstanceOf(
      AtencionNoEditableError,
    );
    expect(a.log.some((l) => l.startsWith('insumos.eliminar'))).toBe(false);
    const b = armar();
    expect(
      await errorDe(b.servicio.quitarInsumo(actor({ clinicaId: null }), ATENCION, 'l-9')),
    ).toBeInstanceOf(ProhibidoError);
    expect(b.log).toEqual([]);
  });
});

// Tramo de integración: topes de las líneas que consume Facturación (`docs/contratos-integracion.md`,
// pendiente 16). M3 rechaza el aviso completo si una línea pasa de 9999999999.99 (cantidad por precio):
// M1 la rechaza al agregarla. El límite exacto es 3 x 3333333333.33 = 9999999999.99.
describe('topes del total de la línea que consume Facturación (tramo de integración)', () => {
  const PRECIO_TOPE = '3333333333.33';
  const PRECIO_PASADO = '3333333333.34';

  describe('servicio', () => {
    it('en el límite exacto del total (3 x 3333333333.33) se agrega; un centavo más por unidad es DATOS_INVALIDOS en cantidad y no se escribe', async () => {
      const enElLimite = armar();
      enElLimite.catalogo.servicios = [servicioDelCatalogo({ precioBase: PRECIO_TOPE })];
      await enElLimite.servicio.agregarServicio(actor(), ATENCION, {
        servicioId: SERVICIO_ID,
        cantidad: 3,
      });
      expect(enElLimite.servicios.agregadas).toHaveLength(1);

      const pasado = armar();
      pasado.catalogo.servicios = [servicioDelCatalogo({ precioBase: PRECIO_PASADO })];
      const error = await errorDe(
        pasado.servicio.agregarServicio(actor(), ATENCION, {
          servicioId: SERVICIO_ID,
          cantidad: 3,
        }),
      );
      expect(error).toBeInstanceOf(DatosInvalidosError);
      expect(error.detalles).toEqual([
        {
          campo: 'cantidad',
          problema: 'El total de la línea (cantidad por precio) no puede pasar de 9999999999.99',
        },
      ]);
      expect(pasado.servicios.agregadas).toEqual([]);
      expect(pasado.log).not.toContain('servicios.agregar(tx)');
      expect(pasado.log.at(-1)).toBe('tx:revertida');
    });

    it('usa el precio que se congelaría para el tamaño de la mascota: el de MEDIANO pasa de largo aunque el base quepa', async () => {
      const a = armar();
      a.catalogo.servicios = [
        servicioDelCatalogo({
          precioBase: '1000.00',
          preciosPorTamano: { MEDIANO: PRECIO_PASADO },
        }),
      ];
      const error = await errorDe(
        a.servicio.agregarServicio(actor(), ATENCION, { servicioId: SERVICIO_ID, cantidad: 3 }),
      );
      expect(error).toBeInstanceOf(DatosInvalidosError);
      expect(a.servicios.agregadas).toEqual([]);
    });
  });

  describe('insumo', () => {
    const pedido = (p: ProductoDisponible, cantidad: string) => ({
      productoId: p.productoId,
      cantidad,
    });

    it('en el límite exacto del total (3 x 3333333333.33) se agrega; un centavo más por unidad es DATOS_INVALIDOS en cantidad y no se escribe', async () => {
      const enElLimite = armar();
      const bueno = producto({ ...productoJeringa(), precioBase: PRECIO_TOPE });
      enElLimite.farmacia.productos = [bueno];
      await enElLimite.servicio.agregarInsumo(actor(), ATENCION, pedido(bueno, '3'));
      expect(enElLimite.insumos.agregadas).toHaveLength(1);

      const pasado = armar();
      const malo = producto({ ...productoJeringa(), precioBase: PRECIO_PASADO });
      pasado.farmacia.productos = [malo];
      const error = await errorDe(
        pasado.servicio.agregarInsumo(actor(), ATENCION, pedido(malo, '3')),
      );
      expect(error).toBeInstanceOf(DatosInvalidosError);
      expect(error.detalles).toEqual([
        {
          campo: 'cantidad',
          problema: 'El total de la línea (cantidad por precio) no puede pasar de 9999999999.99',
        },
      ]);
      expect(pasado.insumos.agregadas).toEqual([]);
      expect(pasado.log).not.toContain('tx:inicio');
    });

    it('la cantidad también cuenta con decimales: 2.5 x 4000000000.00 pasa del tope y 2.5 x 3999999999.99 no', async () => {
      const a = armar();
      const caro = producto({ ...productoJeringa(), precioBase: '4000000000.00' });
      a.farmacia.productos = [caro];
      await expect(
        a.servicio.agregarInsumo(actor(), ATENCION, pedido(caro, '2.5')),
      ).rejects.toBeInstanceOf(DatosInvalidosError);
      const justo = producto({ ...productoJeringa(), precioBase: '3999999999.99' });
      a.farmacia.productos = [justo];
      await a.servicio.agregarInsumo(actor(), ATENCION, pedido(justo, '2.5'));
      expect(a.insumos.agregadas).toHaveLength(1);
    });
  });
});
