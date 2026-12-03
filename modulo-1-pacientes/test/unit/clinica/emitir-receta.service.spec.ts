// Feature M1-011
// Dominio de la receta y casos de uso sin Nest ni base (T014): vencimiento y su cálculo con el día de
// la clínica, validación de ítems, emisión, regla y efecto de finalización, armar, quitar e imprimir,
// con los puertos en memoria de `test/support`.
import { AtencionNoEditableError } from '../../../src/domain/errors/atencion-no-editable.error';
import {
  DatosInvalidosError,
  VersionEnConflictoError,
} from '../../../src/domain/errors/error-dominio';
import { NoEsAutorError } from '../../../src/domain/errors/no-es-autor.error';
import { RecetaNoEncontradaError } from '../../../src/domain/errors/receta-no-encontrada.error';
import { RecetaSinItemsError } from '../../../src/domain/errors/receta-sin-items.error';
import { VencimientoRecetaInvalidoError } from '../../../src/domain/errors/vencimiento-receta-invalido.error';
import { Atencion } from '../../../src/domain/model/clinica/atencion';
import type { ContextoFinalizacionAtencion } from '../../../src/domain/model/clinica/contexto-finalizacion-atencion';
import {
  ItemReceta,
  normalizarCantidad,
  validarItemsDeReceta,
} from '../../../src/domain/model/clinica/item-receta';
import {
  datosDeRecetaEmitida,
  Receta,
  sumarDias,
  validarRecetaEditada,
  validarVencimientoEnDias,
} from '../../../src/domain/model/clinica/receta';
import { DocumentoIdentidad } from '../../../src/domain/model/registro/documento-identidad';
import { Tutor } from '../../../src/domain/model/registro/tutor';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import {
  EmitirRecetaAlFinalizar,
  ReglaRecetaConAlMenosUnItem,
} from '../../../src/application/services/clinica/emitir-receta-al-finalizar';
import { EmitirRecetaService } from '../../../src/application/services/clinica/emitir-receta.service';
import { RecetaEnDetalleDeAtencion } from '../../../src/application/services/clinica/receta-en-detalle-de-atencion';
import type { RecetaEmitidaDatos } from '../../../src/domain/model/clinica/receta';
import { AlmacenAtenciones, AtencionesMemoria } from '../../support/atenciones-memoria';
import { TransaccionMemoria } from '../../support/dobles';
import { unaMascota } from '../../support/mascota-ejemplo';
import {
  AlmacenMascotas,
  ConsecutivoMemoria,
  MascotasMemoria,
} from '../../support/mascotas-memoria';
import { AlmacenRecetas, RecetaItemsMemoria, RecetasMemoria } from '../../support/recetas-memoria';
import { AlmacenTutores, TutoresMemoria } from '../../support/tutores-memoria';

const CLINICA = '11111111-1111-4111-8111-111111111111';
const VET = '44444444-4444-4444-8444-444444444444';
const AHORA = new Date('2026-12-02T03:55:00Z'); // 22:55 del 1 de dic en Bogotá

const actor = (cambios: Partial<UsuarioAutenticado> = {}): UsuarioAutenticado => ({
  usuarioId: VET,
  clinicaId: CLINICA,
  nombre: 'Dra. Laura Gómez',
  roles: ['VETERINARIO'],
  sedes: [],
  zonaHoraria: 'America/Bogota',
  tarjetaProfesional: 'MV-12345',
  ...cambios,
});
const pedido = (cambios: object = {}) => ({
  descripcion: 'Amoxicilina 250 mg tabletas',
  cantidad: '14',
  unidad: 'TABLETA',
  indicaciones: '1 tableta cada 12 horas por 7 días',
  ...cambios,
});

describe('Vencimiento de la receta (FR-002)', () => {
  it('por defecto 30 días; vale de 1 a 90 enteros', () => {
    expect(validarVencimientoEnDias(undefined)).toBe(30);
    expect(validarVencimientoEnDias(null)).toBe(30);
    expect(validarVencimientoEnDias(1)).toBe(1);
    expect(validarVencimientoEnDias(90)).toBe(90);
  });

  it('120, 91, 0, negativos, decimales, texto y valores raros se rechazan con VENCIMIENTO_RECETA_INVALIDO', () => {
    for (const valor of [120, 91, 0, -1, 1.5, '30', true, NaN, Infinity, {}, []]) {
      expect(() => validarVencimientoEnDias(valor)).toThrow(VencimientoRecetaInvalidoError);
    }
  });

  it('sumarDias cruza meses, años y el 29 de febrero sin depender de ninguna zona', () => {
    expect(sumarDias('2026-12-01', 30)).toBe('2026-12-31');
    expect(sumarDias('2026-12-01', 31)).toBe('2027-01-01');
    expect(sumarDias('2026-12-01', 90)).toBe('2027-03-01');
    expect(sumarDias('2028-02-28', 1)).toBe('2028-02-29');
    expect(sumarDias('2028-02-28', 2)).toBe('2028-03-01');
    expect(sumarDias('2026-01-31', 1)).toBe('2026-02-01');
  });
});

describe('Ítems de la receta (FR-001)', () => {
  it('normaliza el texto, acepta productoId nulo o ausente y conserva la cantidad como texto', () => {
    const [a, b] = validarItemsDeReceta([
      pedido({
        descripcion: '  Amoxicilina  ',
        productoId: 'a2222222-2222-4222-8222-222222222222',
      }),
      pedido({ productoId: null, cantidad: '2.50' }),
    ]);
    expect(a).toMatchObject({
      descripcion: 'Amoxicilina',
      productoId: 'a2222222-2222-4222-8222-222222222222',
      cantidad: '14',
    });
    expect(b).toMatchObject({ productoId: null, cantidad: '2.50' });
  });

  it('reúne todos los problemas con su posición: obligatorios, cantidad > 0 y largos', () => {
    try {
      validarItemsDeReceta([
        pedido(),
        {},
        pedido({ cantidad: 14 }),
        pedido({ cantidad: '0' }),
        pedido({ cantidad: '0.00' }),
        pedido({ cantidad: '1.005' }),
        pedido({ cantidad: '100000000' }),
        pedido({ descripcion: 'x'.repeat(201) }),
      ]);
      throw new Error('debía fallar');
    } catch (error) {
      expect(error).toBeInstanceOf(DatosInvalidosError);
      const campos = (error as DatosInvalidosError).detalles!.map((d) => d.campo);
      expect(campos).toEqual(
        expect.arrayContaining([
          'items[1].descripcion',
          'items[1].cantidad',
          'items[1].unidad',
          'items[1].indicaciones',
          'items[2].cantidad',
          'items[3].cantidad',
          'items[4].cantidad',
          'items[5].cantidad',
          'items[6].cantidad',
          'items[7].descripcion',
        ]),
      );
      expect(campos.some((c) => c.startsWith('items[0]'))).toBe(false);
    }
  });

  it('un ítem sin producto no es del catálogo y la cantidad viaja sin ceros de más', () => {
    const item = new ItemReceta({
      id: 'i-1',
      clinicaId: CLINICA,
      recetaId: 'r-1',
      productoId: null,
      descripcion: 'x',
      cantidad: '14.00',
      unidad: 'u',
      indicaciones: 'i',
    });
    expect(item.esDelCatalogo).toBe(false);
    expect(item.cantidadParaEvento).toBe('14');
    expect(normalizarCantidad('1.50')).toBe('1.5');
    expect(normalizarCantidad('0.10')).toBe('0.1');
    expect(normalizarCantidad('100')).toBe('100');
  });

  it('validarRecetaEditada: lista vacía es RECETA_SIN_ITEMS; sin lista, DATOS_INVALIDOS; observaciones acotadas', () => {
    expect(() => validarRecetaEditada({ items: [] })).toThrow(RecetaSinItemsError);
    expect(() => validarRecetaEditada({})).toThrow(DatosInvalidosError);
    expect(() => validarRecetaEditada({ items: 'x' })).toThrow(DatosInvalidosError);
    expect(() => validarRecetaEditada({ items: [pedido()], observaciones: 3 })).toThrow(
      DatosInvalidosError,
    );
    expect(() =>
      validarRecetaEditada({ items: [pedido()], observaciones: 'x'.repeat(2001) }),
    ).toThrow(DatosInvalidosError);
    expect(() => validarRecetaEditada({ items: [pedido()], venceEnDias: 120 })).toThrow(
      VencimientoRecetaInvalidoError,
    );
    expect(validarRecetaEditada({ items: [pedido()], observaciones: '   ' })).toMatchObject({
      venceEnDias: 30,
      observaciones: null,
    });
  });
});

function borrador(cambios: Partial<ConstructorParameters<typeof Receta>[0]> = {}): Receta {
  return new Receta({
    id: 'r-1',
    clinicaId: CLINICA,
    sedeId: 's-1',
    atencionId: 'a-1',
    codigo: null,
    mascotaId: 'm-1',
    tutorId: 't-1',
    veterinarioId: VET,
    veterinarioNombre: 'Dra. Laura Gómez',
    tarjetaProfesional: 'MV-12345',
    estado: 'BORRADOR',
    emitidaEn: null,
    venceEnDias: 30,
    venceEn: null,
    observaciones: null,
    version: 1,
    items: [
      new ItemReceta({
        id: 'i-1',
        clinicaId: CLINICA,
        recetaId: 'r-1',
        productoId: null,
        descripcion: 'Amoxicilina',
        cantidad: '14',
        unidad: 'TABLETA',
        indicaciones: 'cada 12 horas',
      }),
    ],
    ...cambios,
  });
}

describe('Receta', () => {
  it('emitir: consecutivo, EMITIDA, instante y vencimiento con el día local de la clínica', () => {
    const emitida = borrador().emitir('RX-000045', AHORA, 'America/Bogota', 'MV-12345');
    expect(emitida).toMatchObject({
      estado: 'EMITIDA',
      codigo: 'RX-000045',
      emitidaEn: AHORA,
      venceEn: '2026-12-31',
    });
    expect(emitida.emitida).toBe(true);
    // El mismo instante en Tokio ya es 2 de diciembre al mediodía.
    expect(borrador().emitir('RX-000046', AHORA, 'Asia/Tokyo', 'MV-1').venceEn).toBe('2027-01-01');
    expect(
      borrador({ venceEnDias: 1 }).emitir('RX-1', AHORA, 'America/Bogota', 'MV-1').venceEn,
    ).toBe('2026-12-02');
  });

  it('una emitida no se edita ni se vuelve a emitir (ATENCION_NO_EDITABLE) y sin ítems no se emite', () => {
    const emitida = borrador().emitir('RX-000045', AHORA, 'America/Bogota', 'MV-12345');
    expect(() => emitida.exigirBorrador()).toThrow(AtencionNoEditableError);
    expect(() =>
      emitida.conBorrador({ venceEnDias: 5, observaciones: null, items: [] }, 'MV-1'),
    ).toThrow(AtencionNoEditableError);
    expect(() => emitida.emitir('RX-000046', AHORA, 'America/Bogota', 'MV-1')).toThrow(
      AtencionNoEditableError,
    );
    expect(() => borrador().conItems([]).emitir('RX-1', AHORA, 'America/Bogota', 'MV-1')).toThrow(
      RecetaSinItemsError,
    );
  });

  it('el aviso exige una receta emitida con ítems y trae la tarjeta profesional', () => {
    const tutor = new Tutor({
      id: 't-1',
      clinicaId: CLINICA,
      documento: DocumentoIdentidad.de('CC', '1082345678'),
      nombres: 'Ana',
      apellidos: 'Pérez',
      email: null,
      telefono: null,
      direccion: null,
      ciudad: null,
      aceptaRecordatorios: true,
      version: 1,
      actualizadoEn: null,
    });
    const emitida = borrador().emitir('RX-000045', AHORA, 'America/Bogota', 'MV-12345');
    const datos: RecetaEmitidaDatos = datosDeRecetaEmitida(
      emitida,
      { id: 'm-1', nombre: 'Luna' },
      'CANINO',
      tutor,
      'America/Bogota',
    );
    expect(datos).toMatchObject({
      codigo: 'RX-000045',
      emitidaEn: '2026-12-01T22:55:00-05:00',
      venceEn: '2026-12-31',
      tutor: { nombre: 'Ana Pérez', tipoDocumento: 'CC', numeroDocumento: '1082345678' },
      veterinario: { tarjetaProfesional: 'MV-12345' },
    });
    expect(() =>
      datosDeRecetaEmitida(
        borrador(),
        { id: 'm-1', nombre: 'Luna' },
        'CANINO',
        tutor,
        'America/Bogota',
      ),
    ).toThrow();
  });
});

/** Casos de uso con todo en memoria. */
function armarMundo() {
  const mascotas = new AlmacenMascotas();
  const tutores = new AlmacenTutores();
  const almacenAtenciones = new AlmacenAtenciones();
  const almacenRecetas = new AlmacenRecetas();
  const transaccion = new TransaccionMemoria();
  for (const a of [mascotas, tutores, almacenAtenciones, almacenRecetas]) transaccion.registrar(a);
  almacenAtenciones.alDescartarBorrador = (id) => almacenRecetas.alDescartarAtencion(id);

  mascotas.mascotas.set('m-1', unaMascota({ clinicaId: CLINICA }));
  tutores.tutores.set(
    't-1',
    new Tutor({
      id: 't-1',
      clinicaId: CLINICA,
      documento: DocumentoIdentidad.de('CC', '1082345678'),
      nombres: 'Ana',
      apellidos: 'Pérez',
      email: null,
      telefono: null,
      direccion: null,
      ciudad: null,
      aceptaRecordatorios: true,
      version: 1,
      actualizadoEn: null,
    }),
  );
  const atencion = Atencion.iniciar(
    {
      id: 'a-1',
      clinicaId: CLINICA,
      sedeId: 's-1',
      mascotaId: 'm-1',
      tutorId: 't-1',
      tipo: 'CONSULTA',
      veterinarioId: VET,
      veterinarioNombre: 'Dra. Laura Gómez',
    },
    AHORA,
  );
  almacenAtenciones.atenciones.set('a-1', atencion);

  const atenciones = new AtencionesMemoria(almacenAtenciones);
  const recetas = new RecetasMemoria(almacenRecetas);
  const items = new RecetaItemsMemoria(almacenRecetas);
  let n = 0;
  const generador = { nuevoId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` };
  const servicio = new EmitirRecetaService(
    transaccion,
    atenciones,
    recetas,
    items,
    new MascotasMemoria(mascotas),
    new TutoresMemoria(tutores),
    generador,
  );
  const consecutivo = new ConsecutivoMemoria(mascotas);
  const publicados: Array<{ datos: RecetaEmitidaDatos; ocurridoEn: Date }> = [];
  const eventos = {
    recetaEmitida: async (datos: RecetaEmitidaDatos, ocurridoEn: Date) => {
      publicados.push({ datos, ocurridoEn });
    },
  };
  return {
    servicio,
    transaccion,
    almacenAtenciones,
    almacenRecetas,
    mascotas,
    recetas,
    items,
    atenciones,
    consecutivo,
    publicados,
    regla: new ReglaRecetaConAlMenosUnItem(recetas, items),
    efecto: new EmitirRecetaAlFinalizar(recetas, items, consecutivo, eventos),
    atencion,
  };
}

function contexto(
  m: ReturnType<typeof armarMundo>,
  quien: UsuarioAutenticado = actor(),
): ContextoFinalizacionAtencion {
  return {
    atencion: m.almacenAtenciones.atenciones.get('a-1')!.finalizar(AHORA),
    mascota: m.mascotas.mascotas.get('m-1')!,
    tutor: new Tutor({
      id: 't-1',
      clinicaId: CLINICA,
      documento: DocumentoIdentidad.de('CC', '1082345678'),
      nombres: 'Ana',
      apellidos: 'Pérez',
      email: null,
      telefono: null,
      direccion: null,
      ciudad: null,
      aceptaRecordatorios: true,
      version: 1,
      actualizadoEn: null,
    }),
    especieCodigo: 'CANINO',
    servicios: [],
    insumos: [],
    actor: quien,
    ahora: AHORA,
  };
}

describe('EmitirRecetaService', () => {
  it('crea la receta en borrador y la reemplaza conservando su id y subiendo su versión', async () => {
    const m = armarMundo();
    const a = await m.servicio.reemplazar(actor(), 'a-1', { version: 1, items: [pedido()] });
    expect(a).toEqual({ recetaId: expect.any(String), estado: 'BORRADOR', version: 1 });
    const b = await m.servicio.reemplazar(actor(), 'a-1', {
      version: 1,
      venceEnDias: 10,
      items: [pedido({ descripcion: 'Otro' }), pedido()],
    });
    expect(b).toEqual({ recetaId: a.recetaId, estado: 'BORRADOR', version: 2 });
    const guardada = m.almacenRecetas.recetas.get(a.recetaId)!;
    expect(guardada).toMatchObject({ venceEnDias: 10, version: 2, codigo: null });
    expect(m.almacenRecetas.items.get(a.recetaId)!.map((i) => i.descripcion)).toEqual([
      'Otro',
      'Amoxicilina 250 mg tabletas',
    ]);
    expect(m.almacenRecetas.recetas.size).toBe(1);
  });

  it('el orden de los errores es el de M1-009: no existe, finalizada, de otro, versión y datos', async () => {
    const m = armarMundo();
    const cuerpo = { version: 1, items: [pedido()] };
    await expect(m.servicio.reemplazar(actor(), 'otra', cuerpo)).rejects.toMatchObject({
      codigo: 'ATENCION_NO_ENCONTRADA',
    });
    await expect(
      m.servicio.reemplazar(actor({ usuarioId: 'otro' }), 'a-1', cuerpo),
    ).rejects.toBeInstanceOf(NoEsAutorError);
    await expect(
      m.servicio.reemplazar(actor(), 'a-1', { ...cuerpo, version: 7 }),
    ).rejects.toBeInstanceOf(VersionEnConflictoError);
    // Datos malos con versión buena: recién ahí se mira el contenido.
    await expect(
      m.servicio.reemplazar(actor(), 'a-1', { version: 1, items: [] }),
    ).rejects.toBeInstanceOf(RecetaSinItemsError);
    await expect(
      m.servicio.reemplazar(actor(), 'a-1', { version: 'uno', items: [pedido()] }),
    ).rejects.toBeInstanceOf(DatosInvalidosError);
    // Finalizada: no editable aunque lo pida otro veterinario.
    m.almacenAtenciones.atenciones.set('a-1', m.atencion.finalizar(AHORA));
    await expect(
      m.servicio.reemplazar(actor({ usuarioId: 'otro' }), 'a-1', cuerpo),
    ).rejects.toBeInstanceOf(AtencionNoEditableError);
    expect(m.almacenRecetas.recetas.size).toBe(0);
  });

  it('exige la tarjeta profesional del token y un actor con clínica', async () => {
    const m = armarMundo();
    await expect(
      m.servicio.reemplazar(actor({ tarjetaProfesional: undefined }), 'a-1', {
        version: 1,
        items: [pedido()],
      }),
    ).rejects.toBeInstanceOf(DatosInvalidosError);
    await expect(
      m.servicio.reemplazar(actor({ tarjetaProfesional: '  ' }), 'a-1', {
        version: 1,
        items: [pedido()],
      }),
    ).rejects.toBeInstanceOf(DatosInvalidosError);
    await expect(
      m.servicio.reemplazar(actor({ clinicaId: null }), 'a-1', { version: 1, items: [pedido()] }),
    ).rejects.toMatchObject({ codigo: 'PROHIBIDO' });
  });

  it('quitar borra la receta y es 204 aunque no haya; una finalizada no se quita', async () => {
    const m = armarMundo();
    await m.servicio.reemplazar(actor(), 'a-1', { version: 1, items: [pedido()] });
    await m.servicio.quitar(actor(), 'a-1');
    await m.servicio.quitar(actor(), 'a-1');
    expect(m.almacenRecetas.recetas.size).toBe(0);
    m.almacenAtenciones.atenciones.set('a-1', m.atencion.finalizar(AHORA));
    await expect(m.servicio.quitar(actor(), 'a-1')).rejects.toBeInstanceOf(AtencionNoEditableError);
  });

  it('obtenerParaImprimir: solo una emitida de la clínica; el borrador y lo ajeno no existen', async () => {
    const m = armarMundo();
    const { recetaId } = await m.servicio.reemplazar(actor(), 'a-1', {
      version: 1,
      items: [pedido()],
    });
    await expect(m.servicio.obtenerParaImprimir(actor(), recetaId)).rejects.toBeInstanceOf(
      RecetaNoEncontradaError,
    );
    const ctx = contexto(m);
    await m.efecto.aplicar(ctx, { __tipo: 'ContextoTransaccion' });
    const hoja = await m.servicio.obtenerParaImprimir(actor(), recetaId);
    expect(hoja).toMatchObject({
      codigo: 'RX-000001',
      venceEn: '2026-12-31',
      mascota: { nombre: 'Luna', numeroHistoria: 'HC-000001' },
      tutor: { nombre: 'Ana Pérez', numeroDocumento: '1082345678' },
      veterinario: { tarjetaProfesional: 'MV-12345' },
    });
    await expect(
      m.servicio.obtenerParaImprimir(actor({ clinicaId: 'otra' }), recetaId),
    ).rejects.toBeInstanceOf(RecetaNoEncontradaError);
  });

  it('el complemento del detalle devuelve la receta o null', async () => {
    const m = armarMundo();
    const complemento = new RecetaEnDetalleDeAtencion(m.recetas, m.items);
    expect(complemento.campo).toBe('receta');
    expect(await complemento.cargar(CLINICA, 'a-1', actor())).toBeNull();
    await m.servicio.reemplazar(actor(), 'a-1', { version: 1, items: [pedido()] });
    expect(await complemento.cargar(CLINICA, 'a-1', actor())).toMatchObject({
      estado: 'BORRADOR',
      codigo: null,
      items: [expect.objectContaining({ cantidad: '14' })],
    });
    expect(await complemento.cargar('otra', 'a-1', actor())).toBeNull();
  });
});

describe('Regla y efecto de finalización', () => {
  const tx = { __tipo: 'ContextoTransaccion' } as const;

  it('la regla no dice nada si no hay receta, y rechaza la que quedó sin ítems o sin tarjeta', async () => {
    const m = armarMundo();
    await expect(m.regla.verificar(contexto(m), tx)).resolves.toBeUndefined();
    const { recetaId } = await m.servicio.reemplazar(actor(), 'a-1', {
      version: 1,
      items: [pedido()],
    });
    await expect(m.regla.verificar(contexto(m), tx)).resolves.toBeUndefined();
    await expect(
      m.regla.verificar(contexto(m, actor({ tarjetaProfesional: undefined })), tx),
    ).rejects.toBeInstanceOf(DatosInvalidosError);
    m.almacenRecetas.items.set(recetaId, []);
    await expect(m.regla.verificar(contexto(m), tx)).rejects.toBeInstanceOf(RecetaSinItemsError);
  });

  it('el efecto sin receta no toma consecutivo ni publica', async () => {
    const m = armarMundo();
    await m.efecto.aplicar(contexto(m), tx);
    expect(m.consecutivo.llamadas).toBe(0);
    expect(m.publicados).toEqual([]);
  });

  it('el efecto emite con el siguiente consecutivo, guarda la receta y publica con el instante de la finalización', async () => {
    const m = armarMundo();
    m.mascotas.contadores.set(`${CLINICA}|RECETA`, 44);
    const { recetaId } = await m.servicio.reemplazar(actor(), 'a-1', {
      version: 1,
      items: [pedido()],
    });
    await m.efecto.aplicar(contexto(m), tx);
    expect(m.almacenRecetas.recetas.get(recetaId)).toMatchObject({
      estado: 'EMITIDA',
      codigo: 'RX-000045',
      venceEn: '2026-12-31',
    });
    expect(m.publicados).toHaveLength(1);
    expect(m.publicados[0].ocurridoEn).toEqual(AHORA);
    expect(m.publicados[0].datos).toMatchObject({ recetaId, codigo: 'RX-000045' });
  });

  it('si la receta ya no es un borrador con esa versión, la finalización se rechaza (VERSION_EN_CONFLICTO)', async () => {
    const m = armarMundo();
    const { recetaId } = await m.servicio.reemplazar(actor(), 'a-1', {
      version: 1,
      items: [pedido()],
    });
    const real = m.recetas.emitir.bind(m.recetas);
    m.recetas.emitir = async () => {
      await real(m.almacenRecetas.recetas.get(recetaId)!);
      return false;
    };
    await expect(m.efecto.aplicar(contexto(m), tx)).rejects.toBeInstanceOf(VersionEnConflictoError);
    expect(m.publicados).toEqual([]);
  });
});
