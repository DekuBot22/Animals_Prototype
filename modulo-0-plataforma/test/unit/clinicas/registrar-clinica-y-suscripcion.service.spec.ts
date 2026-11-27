// Feature M0-002
// Casos de uso de clínicas con puertos en memoria: registrar (US1), consultar y gestionar la
// suscripción (US2). Cada escenario de la spec lleva su nombre.
import { ConsultarClinicasService } from '../../../src/application/services/clinicas/consultar-clinicas.service';
import { GestionarSuscripcionService } from '../../../src/application/services/clinicas/gestionar-suscripcion.service';
import { RegistrarClinicaYSuscripcionService } from '../../../src/application/services/clinicas/registrar-clinica-y-suscripcion.service';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import type { RegistrarClinicaComando } from '../../../src/domain/ports/in/clinicas/registrar-clinica-y-suscripcion.use-case';
import { ClinicasMemoria, GeneradorContrasenaTemporalFalso } from '../../support/clinicas-memoria';
import { TransaccionMemoria } from '../../support/dobles';
import {
  crearUsuarioDePrueba,
  GeneradorSecretosFalso,
  HasheadorFalso,
  UsuarioIdentidadMemoria,
} from '../../support/identidad-memoria';

const SUPERADMIN_ID = '99999999-9999-4999-8999-999999999999';
const actor: UsuarioAutenticado = {
  usuarioId: SUPERADMIN_ID,
  clinicaId: null,
  nombre: 'Operador',
  roles: ['SUPERADMIN'],
  sedes: [],
  zonaHoraria: 'America/Bogota',
};

function comando(cambios: Partial<RegistrarClinicaComando> = {}): RegistrarClinicaComando {
  return {
    razonSocial: 'Patitas Felices SAS',
    nombreComercial: 'Patitas Felices',
    nit: '900.123.456-7',
    plan: 'BASICO',
    primeraSede: { nombre: 'Sede Centro', direccion: 'Calle 15 # 4-20', ciudad: 'Santa Marta' },
    administrador: { nombre: 'Ana Pérez', email: 'Ana@Patitas.co ' },
    ...cambios,
  };
}

function armar() {
  const usuarios = new UsuarioIdentidadMemoria();
  const clinicas = new ClinicasMemoria(usuarios);
  const transaccion = new TransaccionMemoria();
  transaccion.registrar(usuarios);
  transaccion.registrar(clinicas);
  const hasheador = new HasheadorFalso();
  const registrar = new RegistrarClinicaYSuscripcionService(
    transaccion,
    clinicas,
    hasheador,
    new GeneradorSecretosFalso(),
    new GeneradorContrasenaTemporalFalso(),
  );
  const consultar = new ConsultarClinicasService(clinicas);
  const suscripcion = new GestionarSuscripcionService(transaccion, clinicas);
  return { usuarios, clinicas, transaccion, registrar, consultar, suscripcion };
}

describe('US1 · Registrar clínica', () => {
  it('Registro completo: crea clínica, primera sede y administrador, y entrega la contraseña temporal una vez', async () => {
    const { registrar, clinicas, usuarios } = armar();
    const r = await registrar.ejecutar(actor, comando());

    expect(r.administrador.email).toBe('ana@patitas.co');
    expect(r.administrador.contrasenaTemporal).toMatch(/^Temporal\d{8}$/);
    const ficha = await clinicas.buscarFicha(r.clinicaId);
    expect(ficha?.clinica).toMatchObject({
      nit: '9001234567',
      estado: 'ACTIVA',
      plan: 'BASICO',
      version: 1,
    });
    expect(ficha).toMatchObject({ sedesActivas: 1, usuariosActivos: 1 });
    const admin = usuarios.actual(r.administrador.usuarioId);
    expect(admin.roles).toEqual(['ADMIN_CLINICA']);
    expect(admin.sedes).toEqual([r.sedeId]);
    expect(admin.clinicaId).toBe(r.clinicaId);
    expect(admin.debeCambiarContrasena).toBe(true);
    expect(clinicas.autoresDe(r.clinicaId).creadoPor).toBe(SUPERADMIN_ID);
  });

  it('NFR-002: solo se guarda el hash de la contraseña temporal, nunca el texto', async () => {
    const { registrar, usuarios } = armar();
    const r = await registrar.ejecutar(actor, comando());
    const admin = usuarios.actual(r.administrador.usuarioId);
    expect(admin.contrasenaHash).toBe(`hash:${r.administrador.contrasenaTemporal}`);
    expect(admin.contrasenaHash).not.toBe(r.administrador.contrasenaTemporal);
  });

  it('Registro sin zona horaria: la clínica queda con America/Bogota', async () => {
    const { registrar, clinicas } = armar();
    const r = await registrar.ejecutar(actor, comando({ zonaHoraria: undefined }));
    expect((await clinicas.buscarFicha(r.clinicaId))?.clinica.zonaHoraria).toBe('America/Bogota');
  });

  it('con zona horaria indicada la guarda', async () => {
    const { registrar, clinicas } = armar();
    const r = await registrar.ejecutar(actor, comando({ zonaHoraria: 'America/Lima' }));
    expect((await clinicas.buscarFicha(r.clinicaId))?.clinica.zonaHoraria).toBe('America/Lima');
  });

  it('FR-006: una zona que no existe se rechaza con ZONA_HORARIA_INVALIDA y no crea nada', async () => {
    const { registrar, clinicas, usuarios } = armar();
    await expect(
      registrar.ejecutar(actor, comando({ zonaHoraria: 'Marte/Olympus' })),
    ).rejects.toMatchObject({
      codigo: 'ZONA_HORARIA_INVALIDA',
      http: 400,
    });
    expect(clinicas.filas.size).toBe(0);
    expect(usuarios.usuarios.size).toBe(0);
  });

  it('NIT repetido: se rechaza con NIT_DUPLICADO sin crear nada', async () => {
    const { registrar, clinicas, usuarios } = armar();
    await registrar.ejecutar(actor, comando());
    const clinicasAntes = clinicas.filas.size;
    const sedesAntes = clinicas.sedes.size;
    const usuariosAntes = usuarios.usuarios.size;

    await expect(
      registrar.ejecutar(
        actor,
        comando({ administrador: { nombre: 'Otra', email: 'otra@patitas.co' } }),
      ),
    ).rejects.toMatchObject({
      codigo: 'NIT_DUPLICADO',
      http: 409,
      message: 'Ya existe una clínica con ese NIT.',
    });
    expect(clinicas.filas.size).toBe(clinicasAntes);
    expect(clinicas.sedes.size).toBe(sedesAntes);
    expect(usuarios.usuarios.size).toBe(usuariosAntes);
  });

  it('caso límite: el NIT se normaliza antes de comparar (con puntos y guion es el mismo NIT)', async () => {
    const { registrar } = armar();
    await registrar.ejecutar(actor, comando({ nit: '900.123.456-7' }));
    await expect(
      registrar.ejecutar(
        actor,
        comando({ nit: '9001234567', administrador: { nombre: 'B', email: 'b@patitas.co' } }),
      ),
    ).rejects.toMatchObject({ codigo: 'NIT_DUPLICADO' });
  });

  it('Correo del administrador repetido: se rechaza con EMAIL_DUPLICADO sin crear nada', async () => {
    const { registrar, clinicas, usuarios } = armar();
    usuarios.agregar(crearUsuarioDePrueba({ email: 'ana@patitas.co' }));

    await expect(registrar.ejecutar(actor, comando())).rejects.toMatchObject({
      codigo: 'EMAIL_DUPLICADO',
      http: 409,
      message: 'Ya existe un usuario con ese correo.',
    });
    expect(clinicas.filas.size).toBe(0);
    expect(clinicas.sedes.size).toBe(0);
    expect(usuarios.usuarios.size).toBe(1);
  });

  it('NFR-001: si algo falla a la mitad no se crea nada (la clínica y la sede se deshacen)', async () => {
    const { registrar, clinicas, usuarios } = armar();
    clinicas.falloDespuesDeLaSede = new Error('la base se cayó');

    await expect(registrar.ejecutar(actor, comando())).rejects.toThrow('la base se cayó');
    expect(clinicas.filas.size).toBe(0);
    expect(clinicas.sedes.size).toBe(0);
    expect(usuarios.usuarios.size).toBe(0);
  });

  it('un plan que no existe se rechaza con DATOS_INVALIDOS', async () => {
    const { registrar } = armar();
    await expect(registrar.ejecutar(actor, comando({ plan: 'ENTERPRISE' }))).rejects.toMatchObject({
      codigo: 'DATOS_INVALIDOS',
    });
  });

  it('los datos de la sede en blanco se guardan como nulos', async () => {
    const { registrar, clinicas } = armar();
    const r = await registrar.ejecutar(
      actor,
      comando({ primeraSede: { nombre: 'Sede Centro', direccion: '  ', telefono: '' } }),
    );
    const sede = clinicas.sedes.get(r.sedeId)!;
    expect(sede).toMatchObject({ direccion: null, ciudad: null, telefono: null });
  });
});

describe('Consultar clínicas', () => {
  it('lista con su plan, estado, sedes activas y usuarios activos, ordenada por nombre', async () => {
    const { consultar, clinicas, usuarios } = armar();
    const b = clinicas.agregarClinica({ nombre: 'Beta', plan: 'PRO' });
    const a = clinicas.agregarClinica({ nombre: 'Alfa' });
    clinicas.agregarSedes(b.id, 2);
    clinicas.agregarSedes(b.id, 1, false);
    usuarios.agregar(
      crearUsuarioDePrueba({
        email: 'u1@b.co',
        clinica: { id: b.id, estado: 'ACTIVA', zonaHoraria: 'America/Bogota' },
      }),
    );
    usuarios.agregar(
      crearUsuarioDePrueba({
        email: 'u2@b.co',
        activo: false,
        clinica: { id: b.id, estado: 'ACTIVA', zonaHoraria: 'America/Bogota' },
      }),
    );

    const pagina = await consultar.listar({});
    expect(pagina.items.map((i) => i.nombreComercial)).toEqual(['Alfa', 'Beta']);
    expect(pagina.items[0]).toMatchObject({ clinicaId: a.id, sedes: 0, usuariosActivos: 0 });
    expect(pagina.items[1]).toMatchObject({
      plan: 'PRO',
      estado: 'ACTIVA',
      sedes: 2,
      usuariosActivos: 1,
    });
    expect(pagina).toMatchObject({ pagina: 1, tamanoPagina: 20, total: 2 });
  });

  it('filtra por estado y por texto (nombre o NIT con puntos) y pagina', async () => {
    const { consultar, clinicas } = armar();
    clinicas.agregarClinica({ nombre: 'Patitas', nit: '9001234567' });
    clinicas.agregarClinica({ nombre: 'Huellas', nit: '8001112223', estado: 'SUSPENDIDA' });
    clinicas.agregarClinica({ nombre: 'Colitas', nit: '7005556667' });

    expect(
      (await consultar.listar({ estado: 'SUSPENDIDA' })).items.map((i) => i.nombreComercial),
    ).toEqual(['Huellas']);
    expect((await consultar.listar({ q: 'pati' })).items.map((i) => i.nombreComercial)).toEqual([
      'Patitas',
    ]);
    expect((await consultar.listar({ q: '900.123' })).items.map((i) => i.nombreComercial)).toEqual([
      'Patitas',
    ]);
    const segunda = await consultar.listar({ pagina: 2, tamanoPagina: 2 });
    expect(segunda.items.map((i) => i.nombreComercial)).toEqual(['Patitas']);
    expect(segunda.total).toBe(3);
  });

  it('un estado o una paginación inválidos se rechazan con DATOS_INVALIDOS', async () => {
    const { consultar } = armar();
    await expect(consultar.listar({ estado: 'BORRADA' })).rejects.toMatchObject({
      codigo: 'DATOS_INVALIDOS',
    });
    await expect(consultar.listar({ tamanoPagina: 500 })).rejects.toMatchObject({
      codigo: 'DATOS_INVALIDOS',
    });
  });

  it('el detalle trae la versión y las fechas con el offset de la zona de la clínica', async () => {
    const { consultar, clinicas } = armar();
    const c = clinicas.agregarClinica({ nombre: 'Patitas', zonaHoraria: 'America/Bogota' });
    const detalle = await consultar.detalle(c.id);
    expect(detalle).toMatchObject({
      clinicaId: c.id,
      version: 1,
      razonSocial: 'Patitas SAS',
      motivoSuspension: null,
    });
    expect(detalle.creadoEn).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-05:00$/);
  });

  it('una clínica que no existe: CLINICA_NO_ENCONTRADA', async () => {
    const { consultar } = armar();
    await expect(consultar.detalle('no-existe')).rejects.toMatchObject({
      codigo: 'CLINICA_NO_ENCONTRADA',
      http: 404,
    });
  });
});

describe('US2 · Suspender, reactivar y cambiar el plan', () => {
  it('Suspensión: queda SUSPENDIDA con su motivo, sube la versión y deja al autor', async () => {
    const { suscripcion, clinicas } = armar();
    const c = clinicas.agregarClinica();
    const r = await suscripcion.cambiarEstado(actor, c.id, {
      estado: 'SUSPENDIDA',
      motivo: ' Falta de pago ',
      version: 1,
    });
    expect(r).toMatchObject({
      estado: 'SUSPENDIDA',
      motivoSuspension: 'Falta de pago',
      version: 2,
    });
    expect(clinicas.autoresDe(c.id).actualizadoPor).toBe(SUPERADMIN_ID);
  });

  it('suspender sin motivo: DATOS_INVALIDOS y no cambia nada', async () => {
    const { suscripcion, clinicas } = armar();
    const c = clinicas.agregarClinica();
    await expect(
      suscripcion.cambiarEstado(actor, c.id, { estado: 'SUSPENDIDA', version: 1 }),
    ).rejects.toMatchObject({
      codigo: 'DATOS_INVALIDOS',
    });
    expect((await clinicas.buscarFicha(c.id))?.clinica).toMatchObject({
      estado: 'ACTIVA',
      version: 1,
    });
  });

  it('Reactivación: vuelve a ACTIVA y se borra el motivo', async () => {
    const { suscripcion, clinicas } = armar();
    const c = clinicas.agregarClinica({ estado: 'SUSPENDIDA' });
    const r = await suscripcion.cambiarEstado(actor, c.id, { estado: 'ACTIVA', version: 1 });
    expect(r).toMatchObject({ estado: 'ACTIVA', motivoSuspension: null, version: 2 });
  });

  it('pedir el estado que ya tiene no cambia nada ni sube la versión', async () => {
    const { suscripcion, clinicas } = armar();
    const c = clinicas.agregarClinica();
    const r = await suscripcion.cambiarEstado(actor, c.id, { estado: 'ACTIVA', version: 1 });
    expect(r.version).toBe(1);
  });

  it('Bajar de plan con exceso de sedes: LIMITE_PLAN_ALCANZADO y el plan sigue igual', async () => {
    const { suscripcion, clinicas } = armar();
    const c = clinicas.agregarClinica({ plan: 'PRO' });
    clinicas.agregarSedes(c.id, 4);
    await expect(
      suscripcion.cambiarPlan(actor, c.id, { plan: 'BASICO', version: 1 }),
    ).rejects.toMatchObject({
      codigo: 'LIMITE_PLAN_ALCANZADO',
      http: 409,
      message: 'El plan de la clínica no permite más sedes o usuarios.',
    });
    expect((await clinicas.buscarFicha(c.id))?.clinica).toMatchObject({ plan: 'PRO', version: 1 });
  });

  it('Bajar de plan con exceso de usuarios: LIMITE_PLAN_ALCANZADO', async () => {
    const { suscripcion, clinicas, usuarios } = armar();
    const c = clinicas.agregarClinica({ plan: 'PRO' });
    clinicas.agregarSedes(c.id, 1);
    for (let i = 0; i < 12; i += 1) {
      usuarios.agregar(
        crearUsuarioDePrueba({
          email: `u${i}@patitas.co`,
          clinica: { id: c.id, estado: 'ACTIVA', zonaHoraria: 'America/Bogota' },
        }),
      );
    }
    await expect(
      suscripcion.cambiarPlan(actor, c.id, { plan: 'BASICO', version: 1 }),
    ).rejects.toMatchObject({
      codigo: 'LIMITE_PLAN_ALCANZADO',
    });
  });

  it('las sedes inactivas y los usuarios inactivos no cuentan contra el límite', async () => {
    const { suscripcion, clinicas, usuarios } = armar();
    const c = clinicas.agregarClinica({ plan: 'PRO' });
    clinicas.agregarSedes(c.id, 2);
    clinicas.agregarSedes(c.id, 5, false);
    for (let i = 0; i < 12; i += 1) {
      usuarios.agregar(
        crearUsuarioDePrueba({
          email: `u${i}@patitas.co`,
          activo: i < 10,
          clinica: { id: c.id, estado: 'ACTIVA', zonaHoraria: 'America/Bogota' },
        }),
      );
    }
    const r = await suscripcion.cambiarPlan(actor, c.id, { plan: 'BASICO', version: 1 });
    expect(r).toMatchObject({ plan: 'BASICO', version: 2 });
  });

  it('subir de plan siempre cabe', async () => {
    const { suscripcion, clinicas } = armar();
    const c = clinicas.agregarClinica({ plan: 'BASICO' });
    const r = await suscripcion.cambiarPlan(actor, c.id, { plan: 'PRO', version: 1 });
    expect(r.plan).toBe('PRO');
  });

  it('con una versión vieja: VERSION_EN_CONFLICTO (estado y plan)', async () => {
    const { suscripcion, clinicas } = armar();
    const c = clinicas.agregarClinica();
    await expect(
      suscripcion.cambiarEstado(actor, c.id, { estado: 'SUSPENDIDA', motivo: 'x', version: 7 }),
    ).rejects.toMatchObject({
      codigo: 'VERSION_EN_CONFLICTO',
      http: 409,
    });
    await expect(
      suscripcion.cambiarPlan(actor, c.id, { plan: 'PRO', version: 0 }),
    ).rejects.toMatchObject({
      codigo: 'VERSION_EN_CONFLICTO',
    });
  });

  it('si otra persona se adelanta entre la lectura y el guardado: VERSION_EN_CONFLICTO', async () => {
    const { suscripcion, clinicas } = armar();
    const c = clinicas.agregarClinica();
    clinicas.conflictosPendientes = 1;
    await expect(
      suscripcion.cambiarPlan(actor, c.id, { plan: 'PRO', version: 1 }),
    ).rejects.toMatchObject({
      codigo: 'VERSION_EN_CONFLICTO',
    });
  });

  it('una clínica que no existe: CLINICA_NO_ENCONTRADA', async () => {
    const { suscripcion } = armar();
    await expect(
      suscripcion.cambiarEstado(actor, 'no-existe', { estado: 'ACTIVA', version: 1 }),
    ).rejects.toMatchObject({
      codigo: 'CLINICA_NO_ENCONTRADA',
    });
    await expect(
      suscripcion.cambiarPlan(actor, 'no-existe', { plan: 'PRO', version: 1 }),
    ).rejects.toMatchObject({
      codigo: 'CLINICA_NO_ENCONTRADA',
    });
  });

  it('un estado o un plan que no existen: DATOS_INVALIDOS', async () => {
    const { suscripcion, clinicas } = armar();
    const c = clinicas.agregarClinica();
    await expect(
      suscripcion.cambiarEstado(actor, c.id, { estado: 'BORRADA', version: 1 }),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
    await expect(
      suscripcion.cambiarPlan(actor, c.id, { plan: 'GRATIS', version: 1 }),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
  });
});
