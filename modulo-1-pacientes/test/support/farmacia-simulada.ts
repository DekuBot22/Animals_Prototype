// Feature M1-008
// Servidor HTTP que simula a Farmacia (M4, servicio S-M4-01) mientras M4 no existe. Responde como
// dice `docs/contratos-integracion.md` (raíz): rutas `/api/productos` y `/api/productos/{id}`,
// campos y tipos del contrato, importes y cantidades como texto decimal, lotes en orden FEFO sin
// vencidos y con los de cantidad 0 o negativa al final, y los errores de la tabla (400, 401, 403
// PROHIBIDO/SEDE_NO_PERMITIDA, 404 PRODUCTO_NO_ENCONTRADO) con `ErrorApi`. El rol y las sedes se
// leen de las claims del token (la firma no se verifica: eso es asunto del M4 real).
// Para probar fallas, `forzar` reemplaza la respuesta (5xx, cuerpo malformado, colgarse...).
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export const ROLES_PERMITIDOS_S_M4_01 = ['VETERINARIO', 'CAJERO', 'AUX_FARMACIA', 'ADMIN_CLINICA'];

export interface LoteM4 {
  loteId: string;
  codigoLote: string;
  fechaVencimiento: string;
  cantidadDisponible: string;
}

/** Un producto tal como lo envía M4 (todo lo decimal, como texto). */
export interface ProductoM4 {
  productoId: string;
  codigo: string;
  nombre: string;
  presentacion: string;
  categoria: string;
  unidad: string;
  requiereReceta: boolean;
  facturableEnAtencion: boolean;
  manejaLote: boolean;
  precioBase: string;
  categoriaImpuesto: string;
  existenciaSede: string;
  lotes: LoteM4[];
}

export const PRODUCTO_VACUNA_ID = 'a1111111-1111-4111-8111-111111111111';
export const PRODUCTO_ANTIBIOTICO_ID = 'a2222222-2222-4222-8222-222222222222';
export const PRODUCTO_JERINGA_ID = 'a3333333-3333-4333-8333-333333333333';
export const PRODUCTO_INEXISTENTE_ID = 'a9999999-9999-4999-8999-999999999999';

/** Vacuna con dos lotes en orden FEFO (vence primero el que sale primero) y uno agotado al final. */
export function productoVacuna(cambios: Partial<ProductoM4> = {}): ProductoM4 {
  return {
    productoId: PRODUCTO_VACUNA_ID,
    codigo: 'VAC-RAB-01',
    nombre: 'Vacuna antirrábica',
    presentacion: 'Frasco 10 dosis',
    categoria: 'VACUNA',
    unidad: 'dosis',
    requiereReceta: false,
    facturableEnAtencion: true,
    manejaLote: true,
    precioBase: '45000.00',
    categoriaImpuesto: 'EXENTO',
    existenciaSede: '24.00',
    lotes: [
      {
        loteId: 'b1111111-1111-4111-8111-111111111111',
        codigoLote: 'L-2027-003',
        fechaVencimiento: '2027-03-31',
        cantidadDisponible: '4.00',
      },
      {
        loteId: 'b2222222-2222-4222-8222-222222222222',
        codigoLote: 'L-2027-009',
        fechaVencimiento: '2027-09-30',
        cantidadDisponible: '20.00',
      },
      {
        loteId: 'b3333333-3333-4333-8333-333333333333',
        codigoLote: 'L-2027-001',
        fechaVencimiento: '2027-01-15',
        cantidadDisponible: '0.00',
      },
    ],
    ...cambios,
  };
}

export function productoAntibiotico(cambios: Partial<ProductoM4> = {}): ProductoM4 {
  return {
    productoId: PRODUCTO_ANTIBIOTICO_ID,
    codigo: 'MED-AMX-250',
    nombre: 'Amoxicilina 250 mg',
    presentacion: 'Caja x 20 tabletas',
    categoria: 'MEDICAMENTO',
    unidad: 'tableta',
    requiereReceta: true,
    facturableEnAtencion: true,
    manejaLote: true,
    precioBase: '1500.50',
    categoriaImpuesto: 'GENERAL',
    existenciaSede: '-2.00',
    lotes: [
      {
        loteId: 'b4444444-4444-4444-8444-444444444444',
        codigoLote: 'L-AMX-77',
        fechaVencimiento: '2026-12-31',
        cantidadDisponible: '-2.00',
      },
    ],
    ...cambios,
  };
}

export function productoJeringa(cambios: Partial<ProductoM4> = {}): ProductoM4 {
  return {
    productoId: PRODUCTO_JERINGA_ID,
    codigo: 'INS-JER-3',
    nombre: 'Jeringa 3 ml',
    presentacion: 'Unidad',
    categoria: 'INSUMO',
    unidad: 'unidad',
    requiereReceta: false,
    facturableEnAtencion: false,
    manejaLote: false,
    precioBase: '800.00',
    categoriaImpuesto: 'EXCLUIDO',
    existenciaSede: '150.00',
    lotes: [],
    ...cambios,
  };
}

export interface LlamadaRecibida {
  metodo: string;
  ruta: string;
  query: Record<string, string>;
  cabeceras: IncomingMessage['headers'];
}

export type RespuestaForzada = (req: IncomingMessage, res: ServerResponse) => void;

const CATEGORIAS = ['MEDICAMENTO', 'VACUNA', 'INSUMO', 'ALIMENTO', 'ACCESORIO'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class FarmaciaSimulada {
  productos: ProductoM4[] = [productoVacuna(), productoAntibiotico(), productoJeringa()];
  llamadas: LlamadaRecibida[] = [];
  /** Si está, responde esto en lugar de lo del contrato (para simular fallas). */
  forzar?: RespuestaForzada;
  private servidor!: Server;
  private readonly conexiones = new Set<ServerResponse>();
  url = '';

  static async iniciar(): Promise<FarmaciaSimulada> {
    const f = new FarmaciaSimulada();
    f.servidor = createServer((req, res) => f.atender(req, res));
    await new Promise<void>((r) => f.servidor.listen(0, '127.0.0.1', r));
    f.url = `http://127.0.0.1:${(f.servidor.address() as AddressInfo).port}`;
    return f;
  }

  reiniciar(): void {
    this.productos = [productoVacuna(), productoAntibiotico(), productoJeringa()];
    this.llamadas = [];
    this.forzar = undefined;
  }

  /** Cierra las respuestas colgadas y el servidor. */
  async cerrar(): Promise<void> {
    for (const res of this.conexiones) res.destroy();
    this.servidor.closeAllConnections();
    await new Promise((r) => this.servidor.close(r));
  }

  private atender(req: IncomingMessage, res: ServerResponse): void {
    const url = new URL(req.url ?? '/', 'http://localhost');
    this.llamadas.push({
      metodo: req.method ?? '',
      ruta: url.pathname,
      query: Object.fromEntries(url.searchParams),
      cabeceras: req.headers,
    });
    this.conexiones.add(res);
    res.on('close', () => this.conexiones.delete(res));
    if (this.forzar) return this.forzar(req, res);
    this.responderSegunContrato(req, res, url);
  }

  private error(
    req: IncomingMessage,
    res: ServerResponse,
    http: number,
    codigoError: string,
    mensaje: string,
    detalles?: Array<{ campo: string; problema: string }>,
  ): void {
    res.writeHead(http, { 'content-type': 'application/json' }).end(
      JSON.stringify({
        codigoError,
        mensaje,
        fecha: '2026-12-01T10:00:00-05:00',
        ruta: (req.url ?? '').split('?')[0],
        correlacionId: String(req.headers['x-correlacion-id'] ?? ''),
        ...(detalles ? { detalles } : {}),
      }),
    );
  }

  private responderSegunContrato(req: IncomingMessage, res: ServerResponse, url: URL): void {
    const token = /^Bearer (.+)$/.exec(String(req.headers.authorization ?? ''))?.[1];
    let claims: { roles?: string[]; sedes?: string[] };
    try {
      claims = JSON.parse(Buffer.from(token?.split('.')[1] ?? '', 'base64url').toString());
    } catch {
      return this.error(
        req,
        res,
        401,
        'NO_AUTENTICADO',
        'Su sesión no es válida o venció; inicie sesión de nuevo.',
      );
    }
    if (!(claims.roles ?? []).some((r) => ROLES_PERMITIDOS_S_M4_01.includes(r)))
      return this.error(
        req,
        res,
        403,
        'PROHIBIDO',
        'El rol del usuario no permite esta operación o el recurso no le corresponde.',
      );
    const sede = String(req.headers['x-sede-id'] ?? '').toLowerCase();
    if (!sede || !(claims.sedes ?? []).some((s) => s.toLowerCase() === sede))
      return this.error(
        req,
        res,
        403,
        'SEDE_NO_PERMITIDA',
        'No tiene acceso a la sede seleccionada.',
      );

    const detalle = /^\/api\/productos\/([^/]+)$/.exec(url.pathname);
    if (req.method === 'GET' && detalle) {
      const producto = UUID.test(detalle[1])
        ? this.productos.find((p) => p.productoId === detalle[1])
        : undefined;
      if (!producto)
        return this.error(
          req,
          res,
          404,
          'PRODUCTO_NO_ENCONTRADO',
          'El producto no existe en la clínica o está archivado.',
        );
      return void res
        .writeHead(200, { 'content-type': 'application/json' })
        .end(JSON.stringify(producto));
    }

    if (req.method === 'GET' && url.pathname === '/api/productos') {
      const q = (url.searchParams.get('q') ?? '').toLowerCase();
      const categoria = url.searchParams.get('categoria');
      const pagina = url.searchParams.get('pagina') ?? '1';
      const tamano = url.searchParams.get('tamanoPagina') ?? '20';
      const soloConExistencia = url.searchParams.get('soloConExistencia') ?? 'false';
      const detalles: Array<{ campo: string; problema: string }> = [];
      if (categoria && !CATEGORIAS.includes(categoria))
        detalles.push({ campo: 'categoria', problema: 'Categoría desconocida' });
      if (!/^[1-9]\d*$/.test(pagina)) detalles.push({ campo: 'pagina', problema: 'Entero >= 1' });
      if (!/^[1-9]\d*$/.test(tamano) || Number(tamano) > 100)
        detalles.push({ campo: 'tamanoPagina', problema: 'Entero entre 1 y 100' });
      if (!['true', 'false'].includes(soloConExistencia))
        detalles.push({ campo: 'soloConExistencia', problema: 'true o false' });
      if (detalles.length > 0)
        return this.error(
          req,
          res,
          400,
          'DATOS_INVALIDOS',
          'Uno o más datos no cumplen las reglas; revise los campos marcados.',
          detalles,
        );
      const coincidencias = this.productos
        .filter((p) => !categoria || p.categoria === categoria)
        .filter((p) => !q || `${p.nombre} ${p.codigo}`.toLowerCase().includes(q))
        .filter((p) => soloConExistencia !== 'true' || Number(p.existenciaSede) > 0);
      const desde = (Number(pagina) - 1) * Number(tamano);
      return void res
        .writeHead(200, { 'content-type': 'application/json' })
        .end(JSON.stringify({ items: coincidencias.slice(desde, desde + Number(tamano)) }));
    }

    this.error(req, res, 404, 'RUTA_NO_ENCONTRADA', 'La ruta solicitada no existe.');
  }
}

// ----- Fallas simuladas -----------------------------------------------------------------
export const responderEstado =
  (estado: number, cuerpo = ''): RespuestaForzada =>
  (_req, res) =>
    void res.writeHead(estado, { 'content-type': 'application/json' }).end(cuerpo);

export const responderJson =
  (cuerpo: unknown, estado = 200): RespuestaForzada =>
  (_req, res) =>
    void res.writeHead(estado, { 'content-type': 'application/json' }).end(JSON.stringify(cuerpo));

/** No responde nunca: el cliente tiene que cortar por su cuenta (timeout). */
export const colgarse: RespuestaForzada = () => undefined;
