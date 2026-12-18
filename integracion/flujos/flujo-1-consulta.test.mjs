// Feature INTEGRACION
import prueba from 'node:test';
import { correoDe } from '../soporte/http.mjs';
import { contexto as c, paso, paciente, agendar, atender, finalizar, cuenta, salidas,
  abrirCaja, facturar, pagar } from '../soporte/operaciones.mjs';

prueba('Flujo 1. Consulta con cita, insumo elegido, factura electrónica y pago', async () => {
  const { tutorId, mascotaId, datos } = await paciente(1);
  const cita = await agendar(paso(1, 1, 'M2-005'), mascotaId);
  const rutaCita = '/api/citas/' + cita.citaId;
  const llegada = paso(1, 2, 'M2-008');
  const sala = await llegada.api(2, 'RECEPCIONISTA')('PATCH', rutaCita + '/llegada', { version: cita.version });
  llegada.igual(sala.estado, 'EN_SALA', 'la llegada debe poner la cita en sala');

  const tomar = paso(1, 3, 'M2-009');
  const agenda = tomar.api(2, 'VETERINARIO');
  const espera = await agenda('GET', '/api/sala-espera');
  tomar.exigir(espera.items.some(i => i.citaId === cita.citaId && i.estado === 'EN_SALA'),
    'la cita debe aparecer en la sala del veterinario');
  const tomada = await agenda('PATCH', rutaCita + '/atender', { version: sala.version });
  tomar.igual(tomada.estado, 'EN_ATENCION', 'el veterinario debe tomar la cita');
  const enlace = new URL(tomada.urlAtencion);
  tomar.igual([enlace.searchParams.get('mascotaId'), enlace.searchParams.get('citaId')],
    [mascotaId, cita.citaId], 'el enlace a M1 debe identificar la mascota y la cita');

  const registrar = paso(1, 4, 'M1-010');
  const ruta = await atender(registrar, mascotaId, 'CONSULTA', { citaId: cita.citaId });
  const loteId = c.lotes['MED-B'];
  await registrar.api(1, 'VETERINARIO')('POST', ruta + '/insumos',
    { productoId: c.medicamento, loteId, cantidad: '2.00' });
  const cierre = paso(1, 5, 'M1-009');
  const atencion = await finalizar(cierre, ruta);
  cierre.igual(atencion.citaId, cita.citaId, 'se debe conservar la referencia a la cita');
  cierre.igual(atencion.servicios.map(l => [l.servicioId, l.precioBase]), [[c.consultaId, '60000.00']],
    'precio congelado de la consulta');
  cierre.igual(atencion.insumos.map(l => [l.productoId, l.loteId, l.precioBase]),
    [[c.medicamento, loteId, '10000.00']], 'lote elegido y precio congelado del insumo');

  const citaFinal = paso(1, 6, 'M2-010');
  await citaFinal.esperar('la cita debe pasar a ATENDIDA', senal =>
    citaFinal.api(2, 'RECEPCIONISTA')('GET', rutaCita, undefined, 200, senal), vista => vista.estado === 'ATENDIDA');
  const cobrar = paso(1, 7, 'M3-004');
  const grupos = await cuenta(cobrar, tutorId, 'se esperaban ambos cargos de la atención',
    lista => lista.length === 1 && lista[0].origenId === atencion.atencionId && lista[0].cargos.length === 2);
  // Recargo festivo (M3-002 y M3-003): 10 % sobre el servicio de consulta, 60000.00 x 1 x 10 % = 6000.00.
  // El insumo no lleva recargo (BR-002 de M3-004).
  cobrar.igual(grupos[0].cargos.map(l => [l.tipo, l.cantidad, l.precioUnitario, l.recargoTipo, l.recargoValor]).sort(),
    [['PRODUCTO', '2.00', '10000.00', null, null], ['SERVICIO', '1.00', '60000.00', 'FESTIVO', '6000.00']],
    'cargos con los precios de M1 y el recargo festivo solo en el servicio');
  await salidas(paso(1, 8, 'M4-007'), c.medicamento, atencion.atencionId, 'SALIDA_ATENCION',
    [['MED-B', '-2.00', '8.00']]);

  await abrirCaja(paso(1, 9, 'M3-011'));
  const emision = paso(1, 10, 'M3-010');
  // Cálculo con las reglas (por línea: base = precio x cantidad + recargo; impuesto = base x porcentaje):
  //   consulta  60000.00 + recargo 6000.00 = 66000.00; GENERAL 19 % = 12540.00
  //   insumo    2 x 10000.00 = 20000.00;               REDUCIDA 5 % = 1000.00
  //   subtotal 80000.00, recargos 6000.00, impuestos 13540.00, total 99540.00 (80000 + 6000 + 13540).
  const factura = await facturar(emision, tutorId, grupos, {
    tutor: datos, totales: ['80000.00', '6000.00', '13540.00', '99540.00'],
  });
  emision.igual(factura.lineas.map(l => [l.categoriaImpuesto, l.porcentajeImpuesto, l.baseGravable, l.valorImpuesto,
    l.recargoTipo, l.recargoPorcentaje, l.recargoValor]).sort(),
  [['GENERAL', '19.00', '66000.00', '12540.00', 'FESTIVO', '10.00', '6000.00'],
    ['REDUCIDA', '5.00', '20000.00', '1000.00', null, null, null]], 'recargo e impuesto por línea');
  await pagar(paso(1, 11, 'M3-012'), factura);

  const fe = paso(1, 12, 'M3-013');
  const asunto = 'Factura ' + factura.numero;
  const resultado = await fe.esperar('se esperaba la aceptación electrónica y el correo de ' + factura.numero, async senal => {
    const vista = await fe.api(3, 'CAJERO')('GET', '/api/facturas/' + factura.facturaId, undefined, 200, senal);
    const estado = vista.estadoDian;
    const correo = estado === 'ACEPTADA' ? await correoDe(datos.email, asunto, fe.nombre, senal) : null;
    return { estado, correo, cufe: vista.cufe };
  }, visto => visto.correo, 100_000);
  // El correo lleva el documento: número, adquiriente, totales y el CUFE que M3 copió en la factura.
  fe.exigir(/^[0-9a-f]{96}$/.test(resultado.cufe), 'la factura aceptada debe traer su CUFE de 96 caracteres hexadecimales');
  const lineas = resultado.correo.Text.split(/\r?\n/);
  for (const linea of [
    asunto,
    `Adquiriente ${datos.nombres} ${datos.apellidos} · ${datos.tipoDocumento} ${datos.numeroDocumento}`,
    'Subtotal 80000.00', 'Recargos 6000.00', 'Impuestos 13540.00', 'Total 99540.00', 'CUFE ' + resultado.cufe,
  ]) fe.exigir(lineas.includes(linea), `el correo debe traer la línea «${linea}». Cuerpo: ${resultado.correo.Text}`);
});
