// Feature INTEGRACION
import prueba from 'node:test';
import { contexto as c, paso, paciente, atender, finalizar, cuenta, salidas,
  abrirCaja, facturar, pagar } from '../soporte/operaciones.mjs';

prueba('Flujo 3. Receta, dispensación por primer vencimiento y cobro', async () => {
  const { tutorId, mascotaId, datos } = await paciente(3);
  const emitir = paso(3, 1, 'M1-011');
  const ruta = await atender(emitir, mascotaId, 'CONSULTA');
  const veterinario = emitir.api(1, 'VETERINARIO');
  const { version } = await veterinario('GET', ruta);
  const { recetaId } = await veterinario('PUT', ruta + '/receta', {
    version, venceEnDias: 7,
    items: [{ productoId: c.medicamento, descripcion: 'Medicamento de prueba', cantidad: '2.00',
      unidad: 'UNIDAD', indicaciones: 'Según la pauta registrada en consulta' }],
  });
  const atencion = await finalizar(emitir, ruta);
  const receta = await veterinario('GET', '/api/recetas/' + recetaId);
  emitir.igual([receta.estado, receta.atencionId], ['EMITIDA', atencion.atencionId], 'receta emitida al finalizar');

  const recibir = paso(3, 2, 'M4-008');
  const auxiliar = recibir.api(4, 'AUX_FARMACIA');
  const base = '/api/recetas-por-dispensar';
  await recibir.esperar('RECETA_EMITIDA debe dejar la receta pendiente en M4',
    senal => auxiliar('GET', base, undefined, 200, senal),
    pagina => pagina.items.some(r => r.recetaId === recetaId && r.codigo === receta.codigo && r.estado === 'PENDIENTE'));
  const entrega = paso(3, 3, 'M4-009');
  const dispensar = entrega.api(4, 'AUX_FARMACIA');
  const detalle = await dispensar('GET', base + '/' + recetaId);
  const [item] = detalle.items;
  entrega.igual(item?.productoId, c.medicamento, 'producto de la receta');
  entrega.igual(item.lotesSugeridos.map(l => [l.loteId, l.fechaVencimiento, l.cantidad]),
    [[c.lotes['MED-A'], c.cercano, '2.00']], 'M4 debe sugerir el lote que vence primero');
  const producto = await dispensar('GET', '/api/productos/' + c.medicamento);
  const salida = await dispensar('POST', base + '/' + recetaId + '/dispensaciones', {
    items: item.lotesSugeridos.map(({ loteId, cantidad }) => ({ itemId: item.itemId, loteId, cantidad })),
  });
  entrega.igual(salida.estadoReceta, 'DISPENSADA', 'la entrega debe completar la receta');
  await salidas(entrega, c.medicamento, salida.dispensacionId, 'SALIDA_DISPENSACION',
    [['MED-A', '-2.00', '8.00']]);

  const cobrar = paso(3, 4, 'M3-006');
  const grupos = await cuenta(cobrar, tutorId, 'se esperaban los cargos de consulta y dispensación',
    lista => lista.length === 2 && lista.some(g => g.origenId === atencion.atencionId)
      && lista.some(g => g.origenId === salida.dispensacionId));
  const consulta = grupos.find(g => g.origenId === atencion.atencionId);
  // Recargo festivo (M3-002 y M3-003) en la consulta: 60000.00 x 1 x 10 % = 6000.00.
  cobrar.igual(consulta.cargos.map(l => [l.tipo, l.cantidad, l.precioUnitario, l.recargoTipo, l.recargoValor]),
    [['SERVICIO', '1.00', '60000.00', 'FESTIVO', '6000.00']], 'cargo de la consulta con el recargo festivo');
  const grupo = grupos.find(g => g.origenId === salida.dispensacionId);
  cobrar.igual(grupo.origen, 'DISPENSACION', 'origen del cargo de farmacia');
  cobrar.igual(grupo.cargos.map(l => [l.tipo, l.cantidad, l.precioUnitario, l.categoriaImpuesto]),
    [['PRODUCTO', '2.00', producto.precioBase, producto.categoriaImpuesto]], 'cantidad y precio vigente de M4');
  cobrar.igual([grupo.cargos[0].recargoTipo, grupo.cargos[0].recargoValor], [null, null],
    'la dispensación no lleva recargo');
  await abrirCaja(paso(3, 5, 'M3-011'));
  // Cálculo con las reglas (por línea: base = precio x cantidad + recargo; impuesto = base x porcentaje):
  //   consulta     60000.00 + recargo 6000.00 = 66000.00; GENERAL 19 % = 12540.00
  //   medicamento  2 x 10000.00 = 20000.00;               REDUCIDA 5 % = 1000.00
  //   subtotal 80000.00, recargos 6000.00, impuestos 13540.00, total 99540.00 (80000 + 6000 + 13540).
  const factura = await facturar(paso(3, 5, 'M3-010'), tutorId, grupos, {
    tutor: datos, totales: ['80000.00', '6000.00', '13540.00', '99540.00'],
  });
  await pagar(paso(3, 6, 'M3-012'), factura);
});
