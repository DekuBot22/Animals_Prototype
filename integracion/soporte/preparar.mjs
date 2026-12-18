// Feature INTEGRACION
// Feature ARRANQUE
import comprobar from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { cliente } from './http.mjs';

function calendario(zonaFija) {
  // M0 solo admite zonas de Intl.supportedValuesOf y UTC. Estas tres zonas
  // cubren las 24 horas con una franja local entre las 08:00 y las 15:59.
  const ahora = new Date();
  const zonaHoraria = zonaFija ?? ['America/Bogota', 'Africa/Nairobi', 'Pacific/Noumea'].find(timeZone => {
    const reloj = new Intl.DateTimeFormat('es', { timeZone, hour: '2-digit', hourCycle: 'h23' });
    const hora = reloj.formatToParts(ahora).find(parte => parte.type === 'hour').value;
    return hora >= '08' && hora < '16';
  });
  comprobar.ok(zonaHoraria, 'Preparación M0-002: no se encontró una zona en horario de atención');
  const calendarioLocal = new Intl.DateTimeFormat('sv-SE', { timeZone: zonaHoraria });
  const fecha = dias => calendarioLocal.format(ahora.getTime() + dias * 86_400_000);
  return { zonaHoraria, hoy: fecha(0), nacimiento: fecha(-730), proxima: fecha(30),
    cercano: fecha(90), lejano: fecha(180), finVigencia: fecha(365) };
}

async function identificar(contexto, rol, email, contrasena, definitiva) {
  const paso = 'Preparación de ' + rol + ' (M0-001)';
  const publico = cliente(contexto, 0, null, paso);
  const entrar = clave => publico('POST', '/auth/login', { email, contrasena: clave }, 200);
  let sesion = await entrar(contrasena);
  if (sesion.usuario.debeCambiarContrasena) {
    contexto.tokens[rol] = sesion.tokenAcceso;
    const contrasenaNueva = definitiva ?? 'Nueva9-' + randomUUID();
    await cliente(contexto, 0, rol, paso)('POST', '/auth/cambiar-contrasena',
      { contrasenaActual: contrasena, contrasenaNueva }, 204);
    sesion = await entrar(contrasenaNueva);
  }
  comprobar.ok(sesion.usuario.roles.includes(rol) && !sesion.usuario.debeCambiarContrasena,
    paso + ': se esperaba una sesión definitiva con el rol solicitado');
  contexto.tokens[rol] = sesion.tokenAcceso;
  return sesion.usuario.usuarioId;
}

async function plataforma(c, email, contrasena, definitiva) {
  await identificar(c, 'SUPERADMIN', email, contrasena, definitiva);
  const operador = cliente(c, 0, 'SUPERADMIN', 'Preparación de clínica (M0-002)');
  const { clinicaId, sedeId, administrador } = await operador('POST', '/admin/clinicas', {
    razonSocial: c.demo ? 'Clínica Demo' : 'Clínica Integración SAS',
    nombreComercial: c.demo ? 'Clínica Demo' : 'Integración', nit: '800197268-4',
    zonaHoraria: c.zonaHoraria, plan: 'PRO',
    primeraSede: { nombre: c.demo ? 'Sede Principal' : 'Centro', ciudad: 'Bogotá', direccion: 'Calle 10', telefono: '6015550100' },
    administrador: { nombre: 'Administración', email: c.demo?.ADMIN_CLINICA.email ?? 'admin-' + c.corrida + '@example.test' },
  });
  delete c.tokens.SUPERADMIN;
  c.clinicaId = clinicaId;
  c.sedeId = sedeId;
  await identificar(c, 'ADMIN_CLINICA', administrador.email, administrador.contrasenaTemporal, definitiva);
  const admin = cliente(c, 0, 'ADMIN_CLINICA', 'Preparación de usuarios (M0-004)');
  for (const rol of ['VETERINARIO', 'RECEPCIONISTA', 'CAJERO', 'AUX_FARMACIA']) {
    const correo = c.demo?.[rol].email ?? rol.toLowerCase() + '-' + c.corrida + '@example.test';
    const usuario = await admin('POST', '/admin/usuarios', {
      nombre: c.demo?.[rol].nombre ?? 'Usuario ' + rol, email: correo, roles: [rol], sedes: [sedeId],
      ...(rol === 'VETERINARIO' ? { tarjetaProfesional: 'TP-12345' } : {}),
    });
    const id = await identificar(c, rol, correo, usuario.contrasenaTemporal, definitiva);
    comprobar.equal(id, usuario.usuarioId, 'Preparación M0-004: la sesión debe pertenecer al usuario creado');
    if (rol === 'VETERINARIO') c.veterinarioId = id;
  }
}

async function pacientes(c) {
  const admin = cliente(c, 1, 'ADMIN_CLINICA', 'Preparación de catálogos (M1-001, M1-002)');
  const especies = await admin('GET', '/api/especies');
  c.especieId = especies.items.find(e => e.codigo === 'CANINO')?.especieId;
  comprobar.ok(c.especieId, 'Preparación M1-001: falta la especie Canino');
  const esquema = await admin('GET', '/api/esquemas-vacunacion/' + c.especieId);
  await admin('PUT', '/admin/esquemas-vacunacion/' + c.especieId, {
    nombre: 'Esquema canino', version: esquema.version,
    dosis: [{ dosisCodigo: 'RABIA', nombre: 'Rabia', orden: 1, edadMinimaSemanas: 12, intervaloDias: 365 }],
  });
  async function servicio(codigo, nombre, categoria, precioBase) {
    const creado = await admin('POST', '/admin/servicios', {
      codigo, nombre, categoria, duracionMin: 30, agendable: true,
      requiereConsentimiento: false, precioBase, categoriaImpuesto: 'GENERAL',
    });
    return creado.servicioId;
  }
  c.consultaId = await servicio(c.demo ? 'CONSULTA' : 'INT-CON', c.demo ? 'Consulta general' : 'Consulta de integración', 'CONSULTA', '60000.00');
  c.vacunacionId = await servicio(c.demo ? 'VACUNACION' : 'INT-VAC', c.demo ? 'Vacunación' : 'Vacunación de integración', 'VACUNACION', '30000.00');
}

async function agenda(c) {
  const admin = cliente(c, 2, 'ADMIN_CLINICA', 'Preparación de horario y jaulas (M2-001, M2-002)');
  await admin('POST', '/admin/plataforma/sincronizar', {}, 200);
  await admin('PUT', `/admin/veterinarios/${c.veterinarioId}/franjas`, {
    franjas: Array.from({ length: c.demo ? 6 : 7 }, (_, i) => ({
      sedeId: c.sedeId, diaSemana: i + 1, horaInicio: '08:00', horaFin: '18:00',
    })),
  });
  async function jaula(codigo, tarifaNoche) {
    const creada = await admin('POST', '/admin/jaulas', {
      sedeId: c.sedeId, codigo, area: 'GENERAL', tamanoMaximo: 'GRANDE',
      tarifaNoche, categoriaImpuesto: 'GENERAL',
    });
    return { jaulaId: creada.jaulaId, codigo, tarifaNoche };
  }
  // Una jaula propia por flujo que hospitaliza: la falla de uno no ocupa la jaula de otro.
  c.jaulas = {
    2: { inicial: await jaula('G-01', '80000.00'), destino: await jaula('G-02', '90000.00') },
    5: { inicial: await jaula('G-03', '80000.00') },
  };
}

async function facturacion(c) {
  const admin = cliente(c, 3, 'ADMIN_CLINICA', 'Preparación fiscal (M3-001)');
  await admin('PUT', '/admin/configuracion-fiscal', {
    razonSocial: c.demo ? 'Clínica Demo' : 'Clínica Integración SAS', nit: '800197268', digitoVerificacion: '4',
    responsableIva: true, direccion: 'Calle 10', ciudad: 'Bogotá', telefono: '6015550100',
    email: c.demo ? 'facturas@demo.test' : 'emisor-' + c.corrida + '@example.test',
    facturacionElectronicaActiva: true, ambiente: 'PRUEBAS',
  });
  for (const [categoria, porcentaje] of [['GENERAL', '19.00'], ['REDUCIDA', '5.00']]) {
    await admin('POST', '/admin/impuestos', { categoria, porcentaje, vigenteDesde: c.hoy });
  }
  await admin('POST', '/admin/numeraciones', {
    tipoDocumento: 'FACTURA', prefijo: 'FE', rangoDesde: 1, rangoHasta: 5000,
    numeroResolucion: '18764000001', fechaResolucion: c.hoy, vigenteDesde: c.hoy,
    vigenteHasta: c.finVigencia, claveTecnica: randomUUID(),
  });
  await admin('POST', '/admin/numeraciones', {
    tipoDocumento: 'NOTA_CREDITO', prefijo: 'NC', rangoDesde: 1, rangoHasta: 5000,
  });
  if (c.demo) return;
  // Recargo festivo del 10 % para las consultas (M3-002) y la fecha local de hoy como festivo propio
  // (M3-003): así todo cargo de consulta lleva el recargo sin depender de la hora ni del día de la corrida.
  // No hay regla nocturna, de modo que la hora no puede añadir otro recargo.
  await admin('PUT', '/admin/recargos/FESTIVO', {
    porcentaje: c.recargoFestivo, activa: true, categoriasServicio: ['CONSULTA'], incluyeDomingos: false,
  }, 200);
  await admin('POST', '/admin/festivos', { fecha: c.hoy, nombre: 'Festivo de integración' });
}

async function farmacia(c) {
  const admin = cliente(c, 4, 'ADMIN_CLINICA', 'Preparación del catálogo (M4-001, M4-002)');
  const auxiliar = cliente(c, 4, 'AUX_FARMACIA', 'Preparación de existencias (M4-003, M4-006)');
  const { proveedorId } = await admin('POST', '/admin/proveedores', {
    razonSocial: 'Suministros SAS', nit: '900123456', digitoVerificacion: '8',
  });
  const items = [];
  async function producto(codigo, nombre, categoria, precioBase, lotes) {
    const { productoId } = await admin('POST', '/admin/productos', {
      codigo, nombre, categoria, precioBase, categoriaImpuesto: 'REDUCIDA',
      presentacion: 'Individual', unidad: 'UNIDAD', manejaLote: Boolean(lotes),
      requiereReceta: false, facturableEnAtencion: true, proveedorPreferidoId: proveedorId,
    });
    const base = { productoId, costoUnitario: '500.00' };
    if (!lotes) items.push({ ...base, cantidad: '10.00' });
    else for (const [codigoLote, fechaVencimiento, cantidad] of lotes) {
      items.push({ ...base, codigoLote, fechaVencimiento, cantidad });
    }
    return productoId;
  }
  c.medicamento = await producto('MED-01', c.demo ? 'Medicamento oral' : 'Medicamento de prueba', 'MEDICAMENTO', '10000.00',
    [['MED-B', c.lejano, '10.00'], ['MED-A', c.cercano, '10.00']]);
  c.gasa = await producto('GAS-01', c.demo ? 'Gasa estéril' : 'Gasa de prueba', 'INSUMO', '1000.00');
  c.venta = await producto('VEN-01', c.demo ? 'Vendaje elástico' : 'Vendaje de prueba', 'INSUMO', '2000.00',
    [['VEN-B', c.lejano, '4.00'], ['VEN-A', c.cercano, '2.00']]);
  c.vacuna = await producto('VAC-01', c.demo ? 'Vacuna antirrábica' : 'Vacuna de prueba', 'VACUNA', '15000.00',
    [['VAC-A', c.cercano, '5.00']]);
  await auxiliar('POST', '/api/entradas', { proveedorId, documentoProveedor: 'FAC-01', items });
  for (const productoId of [c.medicamento, c.vacuna]) {
    const { lotes } = await auxiliar('GET', '/api/productos/' + productoId);
    for (const lote of lotes) c.lotes[lote.codigoLote] = lote.loteId;
  }
  for (const codigo of ['MED-A', 'MED-B', 'VAC-A']) {
    comprobar.ok(c.lotes[codigo], 'Preparación M4-006: falta el lote ' + codigo);
  }
}

export async function preparar(urls, email, contrasena, senal, demo) {
  const c = { urls, tokens: {}, lotes: {}, corrida: randomUUID(), senal,
    ...(demo ? { demo: demo.usuarios } : { recargoFestivo: '10.00' }),
    ...calendario(demo && 'America/Bogota') };
  for (const paso of [plataforma, pacientes, agenda, facturacion, farmacia]) {
    console.log('Preparando ' + paso.name);
    if (paso === plataforma) await plataforma(c, email, contrasena, demo?.definitiva);
    else await paso(c);
  }
  if (demo) return;
  delete c.senal;
  delete c.tokens.ADMIN_CLINICA;
  return c;
}
