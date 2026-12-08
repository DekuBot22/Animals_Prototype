// Feature M4-006
// Escenario para las pruebas de S-M4-01 (e2e y contrato): una clínica nueva con tokens de cada rol,
// un proveedor activo y tres productos creados por la API de M4-002 (amoxicilina con lote, gasas sin
// lote y una vacuna). Las entradas se registran por la API de M4-003; los lotes vencidos, en 0 o
// negativos se siembran en el almacén porque los movimientos que los dejarían así son de otras
// features (M4-005, M4-007 a M4-010). Reloj fijo de `crearAppInventario` (2026-12-04, Bogotá).
import request from 'supertest';
import type { AppInventario } from './app-inventario';
import { claimsBase, firmarToken, SEDE_1, SEDE_2 } from './tokens';

let clinicas = 0;
let lotes = 0;

export class EscenarioProductos {
  clinicaId = `d6d6d6d6-0000-4000-8000-${String(++clinicas).padStart(12, '0')}`;
  proveedorId = '';
  amoxicilina = '';
  gasas = '';
  vacuna = '';

  constructor(readonly m4: AppInventario) {}

  static async crear(m4: AppInventario): Promise<EscenarioProductos> {
    const e = new EscenarioProductos(m4);
    const admin = e.token(['ADMIN_CLINICA']);
    const prov = await request(m4.url)
      .post('/admin/proveedores')
      .set('Authorization', `Bearer ${admin}`)
      .send({
        nit: '900123456',
        digitoVerificacion: '8',
        razonSocial: 'Distribuidora Veterinaria del Caribe S.A.S.',
        email: 'pedidos@proveedor.example',
      })
      .expect(201);
    e.proveedorId = prov.body.proveedorId;
    const crear = async (cuerpo: object) =>
      (
        await request(m4.url)
          .post('/admin/productos')
          .set('Authorization', `Bearer ${admin}`)
          .send({ presentacion: 'Caja', facturableEnAtencion: true, ...cuerpo })
          .expect(201)
      ).body.productoId as string;
    e.amoxicilina = await crear({
      codigo: 'AMX-250',
      nombre: 'Amoxicilina 250 mg',
      presentacion: 'Caja x 20 tabletas',
      categoria: 'MEDICAMENTO',
      unidad: 'TABLETA',
      precioBase: '1500.50',
      categoriaImpuesto: 'GENERAL',
    });
    e.gasas = await crear({
      codigo: 'GAS-01',
      nombre: 'Gasas estériles',
      presentacion: 'Paquete',
      categoria: 'INSUMO',
      unidad: 'UNIDAD',
      facturableEnAtencion: false,
      precioBase: '800',
      categoriaImpuesto: 'EXCLUIDO',
    });
    e.vacuna = await crear({
      codigo: 'VAC-RAB',
      nombre: 'Vacuna antirrábica',
      presentacion: 'Frasco 10 dosis',
      categoria: 'VACUNA',
      unidad: 'DOSIS',
      precioBase: '45000',
      categoriaImpuesto: 'EXENTO',
    });
    return e;
  }

  token(roles: string[], sedes: string[] = [SEDE_1, SEDE_2], clinicaId = this.clinicaId): string {
    return firmarToken(this.m4.par, claimsBase({ roles, clinicaId, sedes }));
  }

  /** GET con el token y la sede indicados (`null` = sin `X-Sede-Id`). */
  get(ruta: string, token: string, sede: string | null = SEDE_1): request.Test {
    const r = request(this.m4.url).get(ruta).set('Authorization', `Bearer ${token}`);
    return sede ? r.set('X-Sede-Id', sede) : r;
  }

  /** Entrada de mercancía por la API (M4-003) de un solo ítem. */
  entrar(productoId: string, item: object, sede = SEDE_1): request.Test {
    return request(this.m4.url)
      .post('/api/entradas')
      .set('Authorization', `Bearer ${this.token(['AUX_FARMACIA'])}`)
      .set('X-Sede-Id', sede)
      .send({
        proveedorId: this.proveedorId,
        documentoProveedor: 'FV-10234',
        items: [{ productoId, cantidad: '100', costoUnitario: '850.00', ...item }],
      });
  }

  /** Siembra un lote con la cantidad dada (vencido, en 0, negativo...). */
  sembrar(
    productoId: string,
    codigoLote: string,
    fechaVencimiento: string | null,
    cantidadDisponible: string,
    sedeId = SEDE_1,
  ): void {
    this.m4.inventario.sembrarLote({
      id: `ee000000-0000-4000-8000-${String(++lotes).padStart(12, '0')}`,
      clinicaId: this.clinicaId,
      sedeId,
      productoId,
      codigoLote,
      fechaVencimiento,
      cantidadDisponible,
    });
  }

  /** Archiva por la API de M4-002 (un producto recién creado tiene la versión 1). */
  archivar(productoId: string, version = 1) {
    return request(this.m4.url)
      .patch(`/admin/productos/${productoId}/archivar`)
      .set('Authorization', `Bearer ${this.token(['ADMIN_CLINICA'])}`)
      .send({ version });
  }
}

export const lote = (cantidad: string, codigoLote: string, fechaVencimiento: string) => ({
  cantidad,
  codigoLote,
  fechaVencimiento,
});
