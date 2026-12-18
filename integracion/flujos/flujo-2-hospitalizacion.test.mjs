// Feature INTEGRACION
import prueba from 'node:test';
import { contexto as c, paso, paciente, ingresar, atender, finalizar, cuenta, salidas,
  abrirCaja, facturar, pagar } from '../soporte/operaciones.mjs';

prueba('Flujo 2. Evolución, traslado, alta y cobro conjunto', async () => {
  const { mascotaId, tutorId, datos } = await paciente(2);
  const { inicial, destino } = c.jaulas[2];
  const ingreso = paso(2, 1, 'M2-012');
  const estancia = await ingresar(ingreso, mascotaId, inicial);
  const { hospitalizacionId } = estancia;
  const ruta = '/api/hospitalizaciones/' + hospitalizacionId;
  const detalle = await ingreso.api(2, 'VETERINARIO')('GET', ruta);
  ingreso.igual(detalle.tramos.map(t => [t.tramoId, t.jaulaId, t.tarifaNoche, t.hasta]),
    [[estancia.tramoId, inicial.jaulaId, inicial.tarifaNoche, null]], 'tarifa congelada al ingresar');

  const tablero = paso(2, 2, 'M2-013');
  const vista = await tablero.api(2, 'VETERINARIO')('GET', '/api/hospitalizacion/tablero');
  const jaula = vista.areas.flatMap(a => a.jaulas).find(j => j.jaulaId === inicial.jaulaId);
  tablero.igual(jaula?.ocupante?.hospitalizacionId, hospitalizacionId, 'la jaula debe mostrar al paciente');
  const enlace = new URL(jaula.ocupante.urlEvolucion);
  tablero.igual([enlace.searchParams.get('mascotaId'), enlace.searchParams.get('hospitalizacionId')],
    [mascotaId, hospitalizacionId], 'referencias de la evolución');

  const evolucion = paso(2, 3, 'M1-009');
  const borrador = await atender(evolucion, mascotaId, 'EVOLUCION', { hospitalizacionId });
  await evolucion.api(1, 'VETERINARIO')('POST', borrador + '/insumos', { productoId: c.gasa, cantidad: '1.00' });
  const atencion = await finalizar(evolucion, borrador);
  evolucion.igual([atencion.tipo, atencion.hospitalizacionId], ['EVOLUCION', hospitalizacionId],
    'la evolución debe pertenecer a la estancia');

  const agrupar = paso(2, 4, 'M3-004');
  const [grupo] = await cuenta(agrupar, tutorId, 'los cargos deben quedar agrupados y bloqueados', lista =>
    lista.length === 1 && lista[0].hospitalizacionId === hospitalizacionId && lista[0].cargos.length === 2);
  agrupar.igual([grupo.origen, grupo.liquidada], ['HOSPITALIZACION', false], 'estancia aún sin liquidar');
  // Recargo festivo (M3-002 y M3-003) solo en el servicio: 60000.00 x 1 x 10 % = 6000.00; el insumo, sin recargo.
  agrupar.igual(grupo.cargos.map(l => [l.tipo, l.cantidad, l.precioUnitario, l.recargoTipo, l.recargoValor]).sort(),
    [['PRODUCTO', '1.00', '1000.00', null, null], ['SERVICIO', '1.00', '60000.00', 'FESTIVO', '6000.00']],
    'cargos de la evolución con el recargo festivo solo en el servicio');
  await abrirCaja(paso(2, 4, 'M3-011'));
  const rechazo = await agrupar.api(3, 'CAJERO')('POST', '/api/facturas',
    { tutorId, cargoIds: [grupo.cargos[0].cargoId] }, 409);
  agrupar.igual(rechazo.codigoError, 'HOSPITALIZACION_EN_CURSO', 'no se puede facturar un cargo suelto antes del alta');
  await salidas(paso(2, 5, 'M4-007'), c.gasa, atencion.atencionId, 'SALIDA_ATENCION',
    [['SIN-LOTE', '-1.00', '9.00']]);

  const traslado = paso(2, 6, 'M2-014');
  const veterinario = traslado.api(2, 'VETERINARIO');
  const cambio = await veterinario('POST', ruta + '/traslados',
    { jaulaId: destino.jaulaId, motivo: 'Cambio de jaula', version: detalle.version });
  const { tramos } = await veterinario('GET', ruta);
  const anterior = tramos.find(t => t.tramoId === estancia.tramoId);
  const nuevo = tramos.find(t => t.tramoId === cambio.tramoId);
  traslado.igual([tramos.length, anterior?.tarifaNoche, nuevo?.jaulaId, nuevo?.tarifaNoche, nuevo?.hasta],
    [2, inicial.tarifaNoche, destino.jaulaId, destino.tarifaNoche, null], 'se deben conservar las dos tarifas');
  traslado.igual(anterior.hasta, nuevo.desde, 'los tramos deben ser contiguos');

  const alta = paso(2, 7, 'M2-015');
  const cierre = await alta.api(2, 'VETERINARIO')('POST', ruta + '/alta',
    { motivoAlta: 'MEJORIA', indicaciones: 'Control posterior', version: cambio.version }, 200);
  alta.igual(cierre.noches, [{ fecha: c.hoy, jaulaCodigo: destino.codigo, area: 'GENERAL',
    tarifaNoche: destino.tarifaNoche }], 'el alta el mismo día cobra una noche del último tramo');

  const liquidar = paso(2, 8, 'M3-005');
  const grupos = await cuenta(liquidar, tutorId, 'ALTA_REGISTRADA debe liberar y liquidar la estancia', lista =>
    lista.length === 1 && lista[0].hospitalizacionId === hospitalizacionId && lista[0].liquidada
      // La cuenta lee los cargos y las estancias liquidadas en dos lecturas: una cuenta puede salir
      // marcada como liquidada sin el cargo de la estancia si el alta se confirma entre ambas.
      && lista[0].cargos.some(l => l.tipo === 'ESTANCIA'));
  const cargos = grupos[0].cargos;
  liquidar.igual(cargos.filter(l => l.tipo === 'ESTANCIA').map(l => [l.cantidad, l.precioUnitario]),
    [['1.00', destino.tarifaNoche]], 'una noche a la tarifa del tramo de alta');
  liquidar.igual(cargos.filter(l => l.tipo !== 'ESTANCIA').map(l => l.cargoId).sort(),
    grupo.cargos.map(l => l.cargoId).sort(), 'la liquidación debe mantener los cargos de la evolución');
  // La estancia no lleva recargo (los recargos no aplican a estancias).
  liquidar.igual(cargos.filter(l => l.tipo === 'ESTANCIA').map(l => [l.recargoTipo, l.recargoValor]), [[null, null]],
    'la estancia no lleva recargo');
  // Cálculo con las reglas (por línea: base = precio x cantidad + recargo; impuesto = base x porcentaje):
  //   consulta de la evolución  60000.00 + recargo 6000.00 = 66000.00; GENERAL 19 % = 12540.00
  //   gasa                      1 x 1000.00 = 1000.00;                REDUCIDA 5 % = 50.00
  //   estancia                  1 noche x 90000.00 = 90000.00;        GENERAL 19 % = 17100.00
  //   subtotal 151000.00, recargos 6000.00, impuestos 29690.00 (12540 + 50 + 17100),
  //   total 186690.00 (151000 + 6000 + 29690).
  const factura = await facturar(paso(2, 9, 'M3-010'), tutorId, grupos, {
    tutor: datos, totales: ['151000.00', '6000.00', '29690.00', '186690.00'],
  });
  await pagar(paso(2, 10, 'M3-012'), factura);
});
