// Feature INTEGRACION
import comprobar from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { cliente, esperarHasta } from './http.mjs';

const ejecutarArchivo = promisify(execFile);
const raizDelProyecto = fileURLToPath(new URL('../../', import.meta.url));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const contexto = JSON.parse(process.env.INTEGRACION_CONTEXTO);

export function paso(flujo, numero, feature) {
  const nombre = `Flujo ${flujo}, paso ${numero} (${feature})`;
  const api = (modulo, rol) => cliente(contexto, modulo, rol, nombre);
  return {
    nombre, api,
    igual: (valor, esperado, mensaje) => comprobar.deepEqual(valor, esperado, nombre + ': ' + mensaje),
    exigir: (valor, mensaje) => comprobar.ok(valor, nombre + ': ' + mensaje),
    esperar: (descripcion, leer, cumple, maxMs) => esperarHasta(async senal => {
      const visto = await leer(senal);
      return { cumple: cumple(visto), visto };
    }, { descripcion: nombre + ': ' + descripcion, maxMs }),
  };
}

export async function paciente(flujo) {
  const recepcion = paso(flujo, 0, 'M1-003').api(1, 'RECEPCIONISTA');
  const datos = {
    nombres: 'Ana', apellidos: 'Prueba ' + flujo, tipoDocumento: 'CC',
    numeroDocumento: String(randomInt(1000000, 10000000)) + '10' + flujo,
    email: `tutor-${flujo}-${contexto.corrida}@example.test`, telefono: '3001234567',
    aceptaRecordatorios: true, ciudad: 'Bogotá', direccion: 'Calle 10',
  };
  const tutor = await recepcion('POST', '/api/tutores', datos);
  const mascota = await paso(flujo, 0, 'M1-004').api(1, 'RECEPCIONISTA')('POST', '/api/mascotas', {
    tutorId: tutor.tutorId, especieId: contexto.especieId, nombre: 'Luna ' + flujo + '-' + contexto.corrida.slice(0, 6),
    sexo: 'HEMBRA', tamano: 'MEDIANO', esterilizado: false, fechaNacimiento: contexto.nacimiento,
  });
  return { tutorId: tutor.tutorId, mascotaId: mascota.mascotaId, datos, tutor, mascota };
}

export async function agendar(p, mascotaId) {
  const recepcion = p.api(2, 'RECEPCIONISTA');
  const { consultaId: servicioId, veterinarioId, hoy: fecha } = contexto;
  const parametros = new URLSearchParams({ servicioId, veterinarioId, fecha });
  const { espacios } = await recepcion('GET', '/api/disponibilidad?' + parametros);
  const libre = espacios.find(e => e.veterinarioId === veterinarioId && Date.parse(e.inicio) > Date.now() + 30 * 60_000);
  p.exigir(libre, 'se esperaba un espacio libre hoy con más de media hora de margen');
  const cita = await recepcion('POST', '/api/citas', { mascotaId, servicioId, veterinarioId, inicio: libre.inicio });
  p.igual(cita.estado, 'PROGRAMADA', 'la cita debe quedar programada');
  return cita;
}

// Cada flujo que hospitaliza usa su propia jaula (c.jaulas[flujo]): si uno falla a mitad y deja la suya
// ocupada, los demás flujos no se ven afectados.
export async function ingresar(p, mascotaId, jaula) {
  return p.api(2, 'VETERINARIO')('POST', '/api/hospitalizaciones', {
    mascotaId, jaulaId: jaula.jaulaId, motivo: 'Observación clínica', infeccioso: false,
  });
}

export async function atender(p, mascotaId, tipo, referencias = {}) {
  const veterinario = p.api(1, 'VETERINARIO');
  const atencion = await veterinario('POST', '/api/atenciones', {
    mascotaId, tipo, motivo: 'Revisión clínica', ...referencias,
  });
  const ruta = '/api/atenciones/' + atencion.atencionId;
  const servicioId = tipo === 'VACUNACION' ? contexto.vacunacionId : contexto.consultaId;
  // M1 pide un entero JSON para servicios y texto decimal para insumos.
  await veterinario('POST', ruta + '/servicios', { servicioId, cantidad: 1 });
  return ruta;
}

export async function finalizar(p, ruta) {
  const veterinario = p.api(1, 'VETERINARIO');
  const { version } = await veterinario('GET', ruta);
  await veterinario('POST', ruta + '/finalizar', { version }, 200);
  const detalle = await veterinario('GET', ruta);
  p.igual(detalle.estado, 'FINALIZADA', 'la atención debe quedar finalizada');
  return detalle;
}

export async function cuenta(p, tutorId, descripcion, lista) {
  const cajero = p.api(3, 'CAJERO');
  const resultado = await p.esperar(descripcion, async senal => {
    return cajero('GET', '/api/cuentas/' + tutorId, undefined, 200, senal);
  }, respuesta => respuesta.grupos && lista(respuesta.grupos));
  p.igual(resultado.tutor.tutorId, tutorId, 'la cuenta debe pertenecer al tutor');
  return resultado.grupos;
}

export async function salidas(p, productoId, origenId, tipo, esperadas) {
  const auxiliar = p.api(4, 'AUX_FARMACIA');
  const parametros = new URLSearchParams({ productoId, desde: contexto.hoy, hasta: contexto.hoy });
  const movimientos = await p.esperar(`se esperaban salidas ${tipo} por lote y saldo ${JSON.stringify(esperadas)}`,
    async senal => {
      const pagina = await auxiliar('GET', '/api/kardex?' + parametros, undefined, 200, senal);
      return pagina.items.filter(m => m.origenId === origenId && m.tipo === tipo);
    }, filas => filas.length === esperadas.length);
  const reales = movimientos.map(m => [m.codigoLote, m.cantidad, m.saldoLote]);
  p.igual(reales.sort(), [...esperadas].sort(), 'lote, cantidad descontada y saldo final del kardex');
}

export async function abrirCaja(p) {
  const cajero = p.api(3, 'CAJERO');
  const ruta = '/api/cajas/sesiones';
  let actual = await cajero('GET', ruta + '/actual', undefined, [200, 409]);
  if (actual.codigoError) {
    p.igual(actual.codigoError, 'CAJA_NO_ABIERTA', 'se esperaba una caja abierta o sin abrir');
    await cajero('POST', ruta, { baseInicial: '0.00' });
    actual = await cajero('GET', ruta + '/actual');
  }
  p.igual(actual.estado, 'ABIERTA', 'el cajero debe tener su caja abierta');
}

// `esperado` fija lo que debe salir de la factura con las reglas del negocio, calculado en cada flujo y
// no leído de la misma API: `tutor` son los datos con los que se creó al tutor en M1 y `totales` es
// [subtotal, totalRecargos, totalImpuestos, total] como texto decimal.
export async function facturar(p, tutorId, grupos, esperado) {
  const cajero = p.api(3, 'CAJERO');
  const cargos = grupos.flatMap(grupo => grupo.cargos);
  const cargoIds = cargos.map(cargo => cargo.cargoId);
  const emitida = await cajero('POST', '/api/facturas', { tutorId, cargoIds });
  const factura = await cajero('GET', '/api/facturas/' + emitida.facturaId);
  p.igual(factura.estado, 'EMITIDA', 'se esperaba una factura emitida');
  const { tutor } = esperado;
  p.igual(
    [factura.adquiriente.tipo, factura.adquiriente.tutorId, factura.adquiriente.nombre,
      factura.adquiriente.tipoDocumento, factura.adquiriente.numeroDocumento, factura.adquiriente.email],
    ['TUTOR', tutorId, tutor.nombres + ' ' + tutor.apellidos, tutor.tipoDocumento, tutor.numeroDocumento, tutor.email],
    'la factura debe usar los datos vigentes del tutor de M1');
  p.igual(factura.lineas.map(l => l.cargoId).sort(), cargoIds.sort(), 'una sola factura con todos los cargos');
  for (const cargo of cargos) {
    const linea = factura.lineas.find(l => l.cargoId === cargo.cargoId);
    p.igual([linea.cantidad, linea.precioUnitario, linea.categoriaImpuesto, linea.valorImpuesto,
      linea.recargoTipo, linea.recargoValor],
    [cargo.cantidad, cargo.precioUnitario, cargo.categoriaImpuesto, cargo.impuestoEstimado,
      cargo.recargoTipo, cargo.recargoValor],
    'la línea debe conservar la cantidad, el precio, el recargo y el impuesto del cargo ' + cargo.cargoId);
  }
  p.igual([factura.subtotal, factura.totalRecargos, factura.totalImpuestos, factura.total], esperado.totales,
    'subtotal, recargos, impuestos y total según las reglas de precio, recargo e impuesto');
  return factura;
}

export async function pagar(p, factura) {
  const cajero = p.api(3, 'CAJERO');
  const ruta = '/api/facturas/' + factura.facturaId;
  const pago = await cajero('POST', ruta + '/pagos', {
    medio: 'EFECTIVO', valor: factura.total, recibido: factura.total,
  });
  p.igual([pago.estadoPago, pago.saldo], ['PAGADA', '0.00'], 'el pago debe cubrir todo el saldo');
  const pagada = await cajero('GET', ruta);
  p.igual([pagada.estadoPago, pagada.saldo], ['PAGADA', '0.00'], 'la factura debe seguir pagada al consultarla');
}

// Decisión de diseño 9 (por confirmar con el equipo), la única excepción a la caja negra de esta suite:
// M2 no expone los avisos de vacuna por REST y ninguna spec lo pide, así que el flujo 5 lee solo la tabla
// `aviso_vacuna` de `agenda_integracion` con un SELECT, filtrando por clínica, mascota y dosis.
export async function avisosDeVacuna(p, mascotaId, dosisCodigo, senal) {
  p.exigir(UUID.test(contexto.clinicaId) && UUID.test(mascotaId) && /^[A-Z_]+$/.test(dosisCodigo),
    'los filtros del SELECT de avisos deben ser identificadores y un código de dosis válidos');
  const consulta = "SELECT row_to_json(a) FROM (SELECT id, estado, fecha_envio::text AS \"fechaEnvio\","
    + " tutor_id AS \"tutorId\", tutor_nombre AS \"tutorNombre\", tutor_telefono AS \"tutorTelefono\","
    + " proxima_dosis_fecha::text AS \"proximaDosisFecha\", tutor_email AS \"tutorEmail\","
    + " acepta_recordatorios AS \"aceptaRecordatorios\", zona_horaria AS \"zonaHoraria\","
    + " sede_id AS \"sedeId\", mascota_id AS \"mascotaId\", dosis_codigo AS \"dosisCodigo\""
    + " FROM aviso_vacuna WHERE clinica_id = '" + contexto.clinicaId + "' AND mascota_id = '" + mascotaId
    + "' AND dosis_codigo = '" + dosisCodigo + "' ORDER BY creado_en) a";
  const { stdout } = await ejecutarArchivo('docker', [
    'compose', 'exec', '-T', 'postgres', 'psql', '-U', 'vet', '-d', 'agenda_integracion', '-At', '-c', consulta,
  ], { cwd: raizDelProyecto, signal: senal, windowsHide: true, timeout: 20_000 });
  return stdout.split(String.fromCharCode(10)).map(linea => linea.trim()).filter(Boolean)
    .map(linea => JSON.parse(linea));
}
