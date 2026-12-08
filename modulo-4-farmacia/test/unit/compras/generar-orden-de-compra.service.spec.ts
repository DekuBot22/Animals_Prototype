// Feature M4-012
import { GenerarOrdenDeCompraService } from '../../../src/application/services/compras/generar-orden-de-compra.service';
import { Proveedor } from '../../../src/domain/model/catalogo/proveedor';
import {
  OrdenCompra,
  cantidadSugerida,
  normalizarItems,
  type DatosOrdenCompra,
  type ItemDeOrden,
} from '../../../src/domain/model/compras/orden-compra';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import {
  ComprasMemoria,
  CorreoProveedorMemoria,
  TransaccionComprasMemoria,
} from '../../support/compras-memoria';
import { AlertasMemoria } from '../../support/alertas-memoria';
import { AlmacenInventario } from '../../support/inventario-memoria';
import { AlmacenProductos, ProductosMemoria } from '../../support/productos-memoria';
import { AlmacenProveedores, ProveedoresMemoria } from '../../support/proveedores-memoria';

const AHORA = new Date('2026-12-05T02:30:00Z');
const ACTOR: UsuarioAutenticado = {
  usuarioId: 'usuario',
  clinicaId: 'clinica',
  sedes: ['sede'],
  nombre: 'Ana',
  roles: ['ADMIN_CLINICA'],
  zonaHoraria: 'America/Bogota',
};
const DATOS: DatosOrdenCompra = {
  id: 'orden',
  clinicaId: 'clinica',
  sedeId: 'sede',
  proveedorId: 'proveedor',
  proveedor: 'Caribe',
  direccionEntrega: 'Calle 1',
  estado: 'ENVIADA',
  observaciones: null,
  numero: 'OC-000001',
  enviadaEn: AHORA,
  enviadaPor: 'usuario',
  motivoCancelacion: null,
  correoPendiente: true,
  correoIntentoHasta: null,
  version: 2,
  creadoEn: AHORA,
  creadoPor: 'usuario',
  actualizadoEn: AHORA,
  actualizadoPor: 'usuario',
};
const item = (productoId: string, cantidad: string, cantidadRecibida = '0.00'): ItemDeOrden => ({
  id: productoId,
  productoId,
  cantidad,
  cantidadRecibida,
  productoNombre: productoId,
  manejaLote: false,
  costoEstimado: null,
});

describe('dominio de órdenes de compra', () => {
  it('Sugerencia con existencia negativa y redondeo hacia arriba', () => {
    expect(cantidadSugerida('5.00', '-0.85')).toBe('10.85');
    expect(cantidadSugerida('5.00', '-0.001')).toBe('10.01');
  });

  it('recepción parcial y completa: requiere que todos los ítems alcancen la cantidad pedida', () => {
    const orden = new OrdenCompra(DATOS, [item('p1', '100'), item('p2', '50', '20')]);
    expect(orden.recibir([{ productoId: 'p1', cantidad: '100' }]).estado).toBe('RECIBIDA_PARCIAL');
    expect(
      orden.recibir([
        { productoId: 'p1', cantidad: '100' },
        { productoId: 'p2', cantidad: '30' },
      ]).estado,
    ).toBe('RECIBIDA');
  });

  it('sobre-recepción: acumula lotes del mismo producto y avisa una vez', () => {
    const orden = new OrdenCompra(DATOS, [item('p1', '10', '6')]);
    const recibida = orden.recibir([
      { productoId: 'p1', cantidad: '2' },
      { productoId: 'p1', cantidad: '3' },
    ]);
    expect(recibida.cantidades.get('p1')).toBe('11.00');
    expect(recibida.advertencias).toEqual([
      { codigo: 'CANTIDAD_SUPERA_PEDIDO', productoId: 'p1', mensaje: expect.any(String) },
    ]);
  });

  it('cancelación: requiere motivo y versión, impide cancelar una recepción parcial y recibir la cancelada', () => {
    const orden = new OrdenCompra(DATOS, []);
    expect(() => orden.cancelar(' ', 2)).toThrow(
      expect.objectContaining({ codigo: 'DATOS_INVALIDOS' }),
    );
    expect(() => orden.cancelar('Duplicada', 1)).toThrow(
      expect.objectContaining({ codigo: 'VERSION_EN_CONFLICTO' }),
    );
    const cambios = orden.cancelar(' Duplicada ', 2);
    expect(cambios).toMatchObject({
      estado: 'CANCELADA',
      motivoCancelacion: 'Duplicada',
      correoPendiente: false,
    });
    expect(() => new OrdenCompra({ ...DATOS, ...cambios }, []).recibir([])).toThrow(
      expect.objectContaining({ codigo: 'ORDEN_NO_EDITABLE' }),
    );
    expect(() =>
      new OrdenCompra({ ...DATOS, estado: 'RECIBIDA_PARCIAL' }, []).cancelar('Duplicada', 2),
    ).toThrow(expect.objectContaining({ codigo: 'ORDEN_NO_EDITABLE' }));
  });

  it('borrador: comprueba cantidades representables y unicidad por producto', () => {
    expect(() => normalizarItems([{ productoId: 'p1', cantidad: '10000000000' }])).toThrow(
      expect.objectContaining({ codigo: 'DATOS_INVALIDOS' }),
    );
    expect(() => normalizarItems([item('p1', '2'), item('P1', '1')])).toThrow(
      expect.objectContaining({ codigo: 'DATOS_INVALIDOS' }),
    );
    expect(normalizarItems([{ productoId: 'p1', cantidad: '1.5', costoEstimado: '0' }])).toEqual([
      { productoId: 'p1', cantidad: '1.50', costoEstimado: '0.00' },
    ]);
  });
});

describe('caso de uso de órdenes con puertos en memoria', () => {
  function escenario() {
    const ordenes = new ComprasMemoria();
    const correo = new CorreoProveedorMemoria();
    const transaccion = new TransaccionComprasMemoria();
    const almacenProveedores = new AlmacenProveedores();
    const almacenProductos = new AlmacenProductos();
    const proveedores = new ProveedoresMemoria(almacenProveedores);
    const alertas = new AlertasMemoria(almacenProductos, new AlmacenInventario());
    const advertir = jest.fn();
    let ahora = AHORA;
    const servicio = new GenerarOrdenDeCompraService(
      ordenes,
      ordenes,
      proveedores,
      new ProductosMemoria(almacenProductos),
      alertas,
      { registrar: jest.fn() },
      correo,
      ordenes,
      { nuevoId: () => 'id' },
      { ahora: () => ahora },
      transaccion,
      advertir,
    );
    transaccion.registrar({ guardar: () => ordenes.instantanea() });
    return {
      servicio,
      ordenes,
      correo,
      proveedores,
      alertas,
      advertir,
      avanzar: (segundos: number) => {
        ahora = new Date(ahora.getTime() + segundos * 1000);
      },
    };
  }

  it('usa el día local de la clínica para sugerir, incluso si en UTC ya es el día siguiente', async () => {
    const { servicio, proveedores, alertas } = escenario();
    await proveedores.crear(
      Proveedor.crear(
        {
          id: 'proveedor',
          clinicaId: 'clinica',
          nit: '900123456',
          digitoVerificacion: '8',
          razonSocial: 'Caribe',
        },
        AHORA,
      ),
      ACTOR.usuarioId,
    );
    const candidatos = jest.spyOn(alertas, 'candidatosStockBajo');
    await expect(servicio.sugerir(ACTOR, 'proveedor', 'sede')).resolves.toEqual({ items: [] });
    expect(candidatos).toHaveBeenCalledWith('clinica', 'sede', '2026-12-04');
  });

  async function borradorParaEnviar() {
    const e = escenario();
    const { ordenes, proveedores } = e;
    await proveedores.crear(
      Proveedor.crear(
        {
          id: 'proveedor',
          clinicaId: 'clinica',
          nit: '900123456',
          digitoVerificacion: '8',
          razonSocial: 'Caribe',
          email: 'pedidos@proveedor.example',
        },
        AHORA,
      ),
      ACTOR.usuarioId,
    );
    await ordenes.crear({
      ...DATOS,
      estado: 'BORRADOR',
      version: 1,
      numero: null,
      correoPendiente: false,
    });
    await ordenes.reemplazar('clinica', 'orden', [item('p1', '1')]);
    return e;
  }

  it('un correo en curso impide un segundo despacho de la misma orden', async () => {
    const { servicio, ordenes, correo } = await borradorParaEnviar();
    let informar!: () => void;
    let continuar!: () => void;
    const empezado = new Promise<void>((resolver) => {
      informar = resolver;
    });
    const entregar = new Promise<void>((resolver) => {
      continuar = resolver;
    });
    correo.alEnviar = () => {
      informar();
      return entregar;
    };
    const primero = servicio.enviar(ACTOR, 'orden', 1);
    await empezado;
    try {
      await expect(servicio.enviar(ACTOR, 'orden', 2, true)).rejects.toMatchObject({
        codigo: 'VERSION_EN_CONFLICTO',
      });
      expect(correo.intentos).toHaveLength(1);
    } finally {
      continuar();
      await primero;
    }
    expect(ordenes.leer('clinica', 'orden')?.datos.correoPendiente).toBe(false);
  });

  it('si falla el cierre tras enviar el correo, devuelve éxito y no vuelve a despacharlo', async () => {
    const { servicio, ordenes, correo, advertir } = await borradorParaEnviar();
    const cerrar = jest
      .spyOn(ordenes, 'cerrarIntentoDeCorreo')
      .mockRejectedValueOnce(new Error('Base de datos no disponible'));

    await expect(servicio.enviar(ACTOR, 'orden', 1)).resolves.toEqual({
      numero: 'OC-000001',
      estado: 'ENVIADA',
      correoPendiente: false,
    });
    expect(cerrar).toHaveBeenCalledWith('clinica', 'orden', expect.any(Date), true);
    expect(correo.intentos).toHaveLength(1);
    expect(advertir).toHaveBeenCalledTimes(1);
    expect(advertir).toHaveBeenCalledWith(expect.stringContaining('cerrar el intento de correo'));
  });

  it('si falla el cierre, rechaza el reenvío durante la reserva y lo acepta 61 segundos después', async () => {
    const { servicio, ordenes, correo, avanzar } = await borradorParaEnviar();
    jest
      .spyOn(ordenes, 'cerrarIntentoDeCorreo')
      .mockRejectedValueOnce(new Error('Base de datos no disponible'));
    await servicio.enviar(ACTOR, 'orden', 1);

    await expect(servicio.enviar(ACTOR, 'orden', 2, true)).rejects.toMatchObject({
      codigo: 'VERSION_EN_CONFLICTO',
    });
    expect(correo.intentos).toHaveLength(1);

    avanzar(61);
    await expect(servicio.enviar(ACTOR, 'orden', 2, true)).resolves.toEqual({
      numero: 'OC-000001',
      estado: 'ENVIADA',
      correoPendiente: false,
    });
    expect(correo.intentos).toHaveLength(2);
    expect(ordenes.leer('clinica', 'orden')?.datos.correoIntentoHasta).toBeNull();
  });
});
