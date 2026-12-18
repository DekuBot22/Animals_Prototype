// Feature INTEGRACION
import prueba from 'node:test';
import { contexto as c, paso, paciente, agendar, ingresar, atender, finalizar, salidas,
  avisosDeVacuna } from '../soporte/operaciones.mjs';

// Fecha YYYY-MM-DD menos `dias` días, sin depender de la zona del equipo.
const restarDias = (fecha, dias) => new Date(Date.parse(fecha + 'T00:00:00Z') - dias * 86_400_000).toISOString().slice(0, 10);

prueba('Flujo 5. Vacuna, cambios de contacto, fallecimiento y alta pendiente', async () => {
  const { tutorId, mascotaId, datos, tutor, mascota } = await paciente(5);
  const aplicar = paso(5, 1, 'M1-010');
  const ruta = await atender(aplicar, mascotaId, 'VACUNACION');
  const veterinario = aplicar.api(1, 'VETERINARIO');
  await veterinario('POST', ruta + '/insumos', {
    productoId: c.vacuna, loteId: c.lotes['VAC-A'], cantidad: '1.00',
    dosisCodigo: 'RABIA', proximaDosisFecha: c.proxima,
  });
  const atencion = await finalizar(aplicar, ruta);
  // La vacuna sale del lote VAC-A (5.00 en existencia): queda 4.00.
  await salidas(paso(5, 1, 'M4-007'), c.vacuna, atencion.atencionId, 'SALIDA_ATENCION', [['VAC-A', '-1.00', '4.00']]);
  const consultarCarnet = paso(5, 2, 'M1-015');
  const carnet = await consultarCarnet.api(1, 'VETERINARIO')('GET', '/api/mascotas/' + mascotaId + '/carnet');
  consultarCarnet.igual(carnet.aplicadas.map(a => [a.dosisCodigo, a.codigoLote, a.proximaDosisFecha]),
    [['RABIA', 'VAC-A', c.proxima]], 'la aplicación y su próxima dosis deben figurar en el carnet');

  // M2-016: VACUNA_APLICADA programa un aviso 7 días antes de la próxima dosis (30 días adelante), con el
  // contacto del tutor que autorizó los recordatorios.
  const programar = paso(5, 3, 'M2-016');
  const avisos = await programar.esperar('VACUNA_APLICADA debe dejar un aviso programado',
    senal => avisosDeVacuna(programar, mascotaId, 'RABIA', senal), filas => filas.length > 0);
  programar.igual(avisos.length, 1, 'una aplicación debe generar un solo aviso');
  const programado = {
    id: avisos[0].id, tutorId, tutorNombre: datos.nombres + ' ' + datos.apellidos, tutorTelefono: datos.telefono,
    estado: 'PROGRAMADO', fechaEnvio: restarDias(c.proxima, 7), proximaDosisFecha: c.proxima,
    tutorEmail: datos.email, aceptaRecordatorios: true, zonaHoraria: c.zonaHoraria, sedeId: c.sedeId,
    mascotaId, dosisCodigo: 'RABIA',
  };
  programar.igual(avisos[0], programado, 'aviso programado con la fecha, el contacto y la zona del aviso');

  const cita = await agendar(paso(5, 4, 'M2-005'), mascotaId);
  const rutaCita = '/api/citas/' + cita.citaId;
  const actualizar = paso(5, 5, 'M1-003');
  const contacto = paso(5, 5, 'M2-018');
  const agenda = contacto.api(2, 'RECEPCIONISTA');
  const inicial = await agenda('GET', rutaCita);
  contacto.igual(inicial.tutor.email, datos.email, 'correo original de la cita futura');
  let version = tutor.version;
  // Se observa cada cambio antes de enviar el siguiente. T022 de M2-018 fija la misma hora para ambos.
  for (const [aceptaRecordatorios, estadoAviso] of [[false, 'SIN_AUTORIZACION'], [true, 'PROGRAMADO']]) {
    // Un correo distinto en cada edición permite observar ambos eventos en las copias de M2.
    const email = (aceptaRecordatorios ? 'autoriza-' : 'retira-') + c.corrida + '@example.test';
    const editado = await actualizar.api(1, 'RECEPCIONISTA')('PUT', '/api/tutores/' + tutorId,
      { ...datos, version, email, aceptaRecordatorios });
    actualizar.igual(editado.aceptaRecordatorios, aceptaRecordatorios, 'autorización guardada en M1');
    version = editado.version;
    await contacto.esperar('TUTOR_ACTUALIZADO debe copiar el correo ' + email,
      senal => agenda('GET', rutaCita, undefined, 200, senal),
      vista => vista.tutor.email === email && vista.estado === 'PROGRAMADA');
    // M2-016 y M2-018: el aviso conserva su fecha, toma el contacto nuevo y se suspende o se reactiva.
    const [vigente] = await contacto.esperar('el aviso debe quedar ' + estadoAviso + ' con el correo ' + email,
      senal => avisosDeVacuna(contacto, mascotaId, 'RABIA', senal),
      filas => filas.length === 1 && filas[0].estado === estadoAviso && filas[0].tutorEmail === email);
    contacto.igual(vigente, { ...programado, estado: estadoAviso, tutorEmail: email, aceptaRecordatorios },
      'el aviso solo cambia de estado y de contacto');
  }

  const estancia = await ingresar(paso(5, 6, 'M2-012'), mascotaId, c.jaulas[5].inicial);
  const fallecer = paso(5, 6, 'M1-005');
  const baja = await fallecer.api(1, 'VETERINARIO')('POST', '/api/mascotas/' + mascotaId + '/fallecimiento',
    { fecha: c.hoy, version: mascota.version }, 200);
  fallecer.igual(baja.estado, 'FALLECIDA', 'el fallecimiento debe inactivar a la mascota');
  const cancelar = paso(5, 7, 'M2-011');
  const consultar = cancelar.api(2, 'VETERINARIO');
  await cancelar.esperar('MASCOTA_INACTIVADA debe cancelar la cita y el aviso, y marcar la estancia activa para alta',
    async senal => {
      const citaActual = await consultar('GET', rutaCita, undefined, 200, senal);
      const ingreso = await consultar('GET', '/api/hospitalizaciones/' + estancia.hospitalizacionId, undefined, 200, senal);
      const avisos = await avisosDeVacuna(cancelar, mascotaId, 'RABIA', senal);
      return { cita: citaActual.estado, estancia: ingreso.estado, requiereAlta: ingreso.requiereAlta,
        avisos: avisos.map(a => ({ id: a.id, estado: a.estado })) };
    }, visto => visto.cita === 'CANCELADA' && visto.estancia === 'ACTIVA' && visto.requiereAlta === true
      && visto.avisos.length === 1 && visto.avisos[0].id === programado.id && visto.avisos[0].estado === 'CANCELADO');
});
