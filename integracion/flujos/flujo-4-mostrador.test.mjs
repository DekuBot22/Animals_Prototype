// Feature INTEGRACION
import prueba from 'node:test';
import { contexto as c, paso, paciente, abrirCaja, salidas, pagar } from '../soporte/operaciones.mjs';

prueba('Flujo 4. Venta con FEFO, faltante en el lote técnico y pago', async () => {
  const { datos } = await paciente(4);
  await abrirCaja(paso(4, 1, 'M3-011'));
  const buscar = paso(4, 2, 'M3-007');
  const pagina = await buscar.api(3, 'CAJERO')('GET', '/api/farmacia/productos?q=Vendaje');
  const producto = pagina.items.find(p => p.productoId === c.venta);
  buscar.exigir(producto, 'M3 debe encontrar el vendaje de M4');
  buscar.igual([producto.precioBase, producto.categoriaImpuesto, producto.existenciaSede],
    ['2000.00', 'REDUCIDA', '6.00'], 'precio, impuesto y existencia en la sede');
  buscar.igual(producto.lotes.map(l => [l.codigoLote, l.fechaVencimiento, l.cantidadDisponible]),
    [['VEN-A', c.cercano, '2.00'], ['VEN-B', c.lejano, '4.00']], 'orden de vencimientos');

  const emitir = paso(4, 3, 'M3-008');
  const cajero = emitir.api(3, 'CAJERO');
  async function vender(cantidad, total) {
    const venta = await cajero('POST', '/api/ventas-mostrador', {
      items: [{ productoId: c.venta, cantidad }],
      adquiriente: { tipo: 'OTRO', tipoDocumento: datos.tipoDocumento, numeroDocumento: datos.numeroDocumento,
        nombre: datos.nombres + ' ' + datos.apellidos, email: datos.email },
    });
    const factura = await cajero('GET', '/api/facturas/' + venta.factura.facturaId);
    emitir.igual([factura.estado, factura.origen, factura.total], ['EMITIDA', 'VENTA_MOSTRADOR', total],
      'se esperaba la factura de mostrador con el 5 % de impuesto');
    return venta;
  }

  // Agotar todo en una sola venta ocultaría una inversión del orden FEFO.
  const primera = await vender('3.00', '6300.00');
  const inventario = paso(4, 4, 'M4-010');
  await salidas(inventario, c.venta, primera.ventaId, 'SALIDA_VENTA',
    [['VEN-A', '-2.00', '0.00'], ['VEN-B', '-1.00', '3.00']]);
  const segunda = await vender('4.00', '8400.00');
  emitir.exigir(segunda.advertencias.some(a => a.productoId === c.venta && a.codigo === 'EXISTENCIA_INSUFICIENTE'),
    'la venta debe advertir la falta de una unidad');
  await salidas(inventario, c.venta, segunda.ventaId, 'SALIDA_VENTA',
    [['VEN-B', '-3.00', '0.00'], ['SIN-LOTE', '-1.00', '-1.00']]);
  const alertas = paso(4, 4, 'M4-011');
  await alertas.esperar('se esperaba la alerta por la unidad faltante',
    senal => alertas.api(4, 'AUX_FARMACIA')('GET', '/api/alertas', undefined, 200, senal),
    lista => lista.items.some(a => a.tipo === 'EXISTENCIA_NEGATIVA' && a.producto.productoId === c.venta
      && a.lote?.codigoLote === 'SIN-LOTE' && a.cantidad === '-1.00'));
  for (const venta of [primera, segunda]) await pagar(paso(4, 5, 'M3-012'), venta.factura);
});
