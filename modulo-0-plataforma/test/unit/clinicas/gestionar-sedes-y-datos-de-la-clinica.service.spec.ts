// Feature M0-003
// Caso de uso «Gestionar sedes y datos de la clínica» con puertos en memoria. Cada escenario de la
// spec lleva su nombre.
import { GestionarSedesYDatosDeLaClinicaService } from '../../../src/application/services/clinicas/gestionar-sedes-y-datos-de-la-clinica.service';
import { ProhibidoError } from '../../../src/domain/errors/error-dominio';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { ClinicasMemoria, SedesMemoria } from '../../support/clinicas-memoria';
import { TransaccionMemoria } from '../../support/dobles';
import {
  crearUsuarioDePrueba,
  GeneradorSecretosFalso,
  UsuarioIdentidadMemoria,
} from '../../support/identidad-memoria';

const ADMIN_ID = '77777777-7777-4777-8777-777777777777';

function armar(plan: 'BASICO' | 'PRO' = 'BASICO', zonaHoraria = 'America/Bogota') {
  const usuarios = new UsuarioIdentidadMemoria();
  const clinicas = new ClinicasMemoria(usuarios);
  const sedes = new SedesMemoria(clinicas, usuarios);
  const transaccion = new TransaccionMemoria();
  transaccion.registrar(usuarios);
  transaccion.registrar(clinicas);
  const clinica = clinicas.agregarClinica({ plan, zonaHoraria });
  const actor: UsuarioAutenticado = {
    usuarioId: ADMIN_ID,
    clinicaId: clinica.id,
    nombre: 'Ana',
    roles: ['ADMIN_CLINICA'],
    sedes: [],
    zonaHoraria,
  };
  const servicio = new GestionarSedesYDatosDeLaClinicaService(
    transaccion,
    clinicas,
    sedes,
    new GeneradorSecretosFalso(),
  );
  const usuario = (sedesDelUsuario: string[], activo = true) =>
    usuarios.agregar(
      crearUsuarioDePrueba({
        email: `u${usuarios.usuarios.size}@patitas.co`,
        clinica: { id: clinica.id, estado: 'ACTIVA', zonaHoraria },
        sedes: sedesDelUsuario,
        activo,
      }),
    );
  return { usuarios, clinicas, sedes, transaccion, clinica, actor, servicio, usuario };
}

const idsDeSedes = (c: ClinicasMemoria) => [...c.sedes.keys()];

describe('US1 · Sedes', () => {
  it('Crear sede: con cupo en el plan y nombre único, la sede queda activa y se ve en la lista', async () => {
    const { servicio, actor, clinicas, sedes } = armar();
    const creada = await servicio.crearSede(actor, {
      nombre: ' Sede Norte ',
      ciudad: 'Santa Marta',
    });

    expect(creada).toMatchObject({
      nombre: 'Sede Norte',
      ciudad: 'Santa Marta',
      direccion: null,
      activa: true,
      version: 1,
      actualizadoEn: expect.stringMatching(/-05:00$/),
    });
    expect((await servicio.listarSedes(actor)).items.map((s) => s.nombre)).toEqual(['Sede Norte']);
    expect(sedes.autoresDe(creada.sedeId)).toEqual({
      creadoPor: ADMIN_ID,
      actualizadoPor: ADMIN_ID,
    });
    expect(clinicas.sedes.get(creada.sedeId)?.clinicaId).toBe(actor.clinicaId);
  });

  it('Límite del plan: con Básico y 2 sedes activas, crear una tercera lanza LIMITE_PLAN_ALCANZADO y no guarda nada', async () => {
    const { servicio, actor, clinicas, clinica } = armar('BASICO');
    clinicas.agregarSedes(clinica.id, 2);

    await expect(servicio.crearSede(actor, { nombre: 'Tercera' })).rejects.toMatchObject({
      codigo: 'LIMITE_PLAN_ALCANZADO',
      http: 409,
      message: 'El plan de la clínica no permite más sedes o usuarios.',
    });
    expect(clinicas.sedes.size).toBe(2);
  });

  it('el límite cuenta sedes ACTIVAS: con una desactivada todavía cabe una nueva', async () => {
    const { servicio, actor, clinicas, clinica } = armar('BASICO');
    clinicas.agregarSedes(clinica.id, 1);
    clinicas.agregarSedes(clinica.id, 1, false);
    await expect(servicio.crearSede(actor, { nombre: 'Nueva' })).resolves.toMatchObject({
      activa: true,
    });
  });

  it('Desactivar sede: queda inactiva, conserva sus datos y sube la versión', async () => {
    const { servicio, actor, clinicas, clinica } = armar();
    clinicas.agregarSedes(clinica.id, 2);
    const [primera] = idsDeSedes(clinicas);

    const r = await servicio.cambiarEstadoSede(actor, primera, { activa: false, version: 1 });
    expect(r).toMatchObject({ sedeId: primera, activa: false, version: 2 });
    expect(clinicas.sedes.get(primera)).toMatchObject({
      activa: false,
      nombre: expect.any(String),
    });
    expect((await servicio.listarSedes(actor)).items).toHaveLength(2);
  });

  it('Reactivar sede: con cupo vuelve a quedar activa', async () => {
    const { servicio, actor, clinicas, clinica } = armar();
    clinicas.agregarSedes(clinica.id, 1);
    clinicas.agregarSedes(clinica.id, 1, false);
    const [, inactiva] = idsDeSedes(clinicas);

    const r = await servicio.cambiarEstadoSede(actor, inactiva, { activa: true, version: 1 });
    expect(r).toMatchObject({ activa: true, version: 2 });
  });

  it('Reactivar sin cupo: con Básico, 2 sedes activas y una desactivada, lanza LIMITE_PLAN_ALCANZADO', async () => {
    const { servicio, actor, clinicas, clinica } = armar('BASICO');
    clinicas.agregarSedes(clinica.id, 2);
    clinicas.agregarSedes(clinica.id, 1, false);
    const inactiva = idsDeSedes(clinicas)[2];

    await expect(
      servicio.cambiarEstadoSede(actor, inactiva, { activa: true, version: 1 }),
    ).rejects.toMatchObject({ codigo: 'LIMITE_PLAN_ALCANZADO' });
    expect(clinicas.sedes.get(inactiva)?.activa).toBe(false);
  });

  it('editar reemplaza nombre y contacto y se puede conservar el propio nombre (aunque cambie la capitalización)', async () => {
    const { servicio, actor } = armar('PRO');
    const norte = await servicio.crearSede(actor, { nombre: 'Sede Norte', telefono: '311' });
    const r = await servicio.editarSede(actor, norte.sedeId, {
      nombre: 'SEDE NORTE',
      ciudad: 'Ciénaga',
      version: 1,
    });
    expect(r).toMatchObject({
      nombre: 'SEDE NORTE',
      ciudad: 'Ciénaga',
      telefono: null,
      version: 2,
    });
  });

  it('SEDE_DUPLICADA: al crear y al editar, sin distinguir mayúsculas', async () => {
    const { servicio, actor } = armar('PRO');
    await servicio.crearSede(actor, { nombre: 'Sede Norte' });
    const sur = await servicio.crearSede(actor, { nombre: 'Sede Sur' });
    await expect(servicio.crearSede(actor, { nombre: 'sede NORTE' })).rejects.toMatchObject({
      codigo: 'SEDE_DUPLICADA',
    });
    await expect(
      servicio.editarSede(actor, sur.sedeId, { nombre: 'SEDE norte', version: 1 }),
    ).rejects.toMatchObject({ codigo: 'SEDE_DUPLICADA' });
  });

  it('una carrera entre dos altas con el mismo nombre la resuelve la base: SEDE_DUPLICADA y nada a medias', async () => {
    const { servicio, actor, sedes, clinicas } = armar('PRO');
    sedes.duplicadoDeLaBase = true;
    await expect(servicio.crearSede(actor, { nombre: 'Sede Norte' })).rejects.toMatchObject({
      codigo: 'SEDE_DUPLICADA',
    });
    expect(clinicas.sedes.size).toBe(0);
  });

  it('SEDE_NO_ENCONTRADA: la sede de otra clínica no existe para el administrador', async () => {
    const { servicio, actor, clinicas } = armar();
    const otra = clinicas.agregarClinica({ nombre: 'Otra' });
    clinicas.agregarSedes(otra.id, 1);
    const [ajena] = idsDeSedes(clinicas);

    await expect(
      servicio.editarSede(actor, ajena, { nombre: 'X', version: 1 }),
    ).rejects.toMatchObject({ codigo: 'SEDE_NO_ENCONTRADA', http: 404 });
    await expect(
      servicio.cambiarEstadoSede(actor, ajena, { activa: false, version: 1 }),
    ).rejects.toMatchObject({ codigo: 'SEDE_NO_ENCONTRADA' });
    expect(clinicas.sedes.get(ajena)).toMatchObject({ activa: true, version: 1 });
  });

  it('VERSION_EN_CONFLICTO: versión vieja, o alguien se adelanta entre la lectura y el guardado', async () => {
    const { servicio, actor, sedes } = armar('PRO');
    const norte = await servicio.crearSede(actor, { nombre: 'Sede Norte' });
    await expect(
      servicio.editarSede(actor, norte.sedeId, { nombre: 'Otro', version: 7 }),
    ).rejects.toMatchObject({ codigo: 'VERSION_EN_CONFLICTO' });
    await expect(
      servicio.cambiarEstadoSede(actor, norte.sedeId, { activa: false, version: 7 }),
    ).rejects.toMatchObject({ codigo: 'VERSION_EN_CONFLICTO' });

    sedes.conflictosPendientes = 1;
    await expect(
      servicio.editarSede(actor, norte.sedeId, { nombre: 'Otro', version: 1 }),
    ).rejects.toMatchObject({ codigo: 'VERSION_EN_CONFLICTO' });
  });

  it('pedir el estado que la sede ya tiene no cambia nada ni sube la versión', async () => {
    const { servicio, actor, clinicas, clinica } = armar();
    clinicas.agregarSedes(clinica.id, 1);
    const [id] = idsDeSedes(clinicas);
    const r = await servicio.cambiarEstadoSede(actor, id, { activa: true, version: 1 });
    expect(r).toMatchObject({ activa: true, version: 1 });
  });

  it('un token sin clínica (superadministrador) no administra ninguna: PROHIBIDO', async () => {
    const { servicio, actor } = armar();
    const sinClinica = { ...actor, clinicaId: null, roles: ['SUPERADMIN'] };
    await expect(servicio.listarSedes(sinClinica)).rejects.toBeInstanceOf(ProhibidoError);
    await expect(servicio.obtenerClinica(sinClinica)).rejects.toBeInstanceOf(ProhibidoError);
    await expect(servicio.crearSede(sinClinica, { nombre: 'X' })).rejects.toBeInstanceOf(
      ProhibidoError,
    );
  });
});

describe('Casos límite · USUARIO_SIN_SEDES y BR-001', () => {
  it('un usuario activo cuya única sede activa es la que se desactiva bloquea la operación', async () => {
    const { servicio, actor, clinicas, clinica, usuario } = armar('PRO');
    clinicas.agregarSedes(clinica.id, 2);
    const [, b] = idsDeSedes(clinicas);
    usuario([b]);

    await expect(
      servicio.cambiarEstadoSede(actor, b, { activa: false, version: 1 }),
    ).rejects.toMatchObject({
      codigo: 'USUARIO_SIN_SEDES',
      http: 409,
      message: 'El usuario quedaría sin ninguna sede activa.',
    });
    expect(clinicas.sedes.get(b)?.activa).toBe(true);
  });

  it('un usuario con otra sede ACTIVA no bloquea; con otra sede inactiva sí; uno inactivo no cuenta', async () => {
    const { servicio, actor, clinicas, clinica, usuario } = armar('PRO');
    clinicas.agregarSedes(clinica.id, 2);
    clinicas.agregarSedes(clinica.id, 1, false);
    const [a, b, apagada] = idsDeSedes(clinicas);
    usuario([a, b]);
    await expect(
      servicio.cambiarEstadoSede(actor, b, { activa: false, version: 1 }),
    ).resolves.toMatchObject({ activa: false });

    clinicas.agregarSedes(clinica.id, 1);
    const [, , , c] = idsDeSedes(clinicas);
    usuario([c, apagada]); // su otra sede está inactiva: depende de `c`
    await expect(
      servicio.cambiarEstadoSede(actor, c, { activa: false, version: 1 }),
    ).rejects.toMatchObject({ codigo: 'USUARIO_SIN_SEDES' });
  });

  it('un usuario inactivo no cuenta (no inicia sesión, así que no queda sin sedes)', async () => {
    const { servicio, actor, clinicas, clinica, usuario } = armar('PRO');
    clinicas.agregarSedes(clinica.id, 2);
    const [, b] = idsDeSedes(clinicas);
    usuario([b], false);
    await expect(
      servicio.cambiarEstadoSede(actor, b, { activa: false, version: 1 }),
    ).resolves.toMatchObject({ activa: false });
  });

  it('los usuarios de otra clínica no cuentan', async () => {
    const { servicio, actor, clinicas, clinica, usuarios } = armar('PRO');
    clinicas.agregarSedes(clinica.id, 2);
    const [, b] = idsDeSedes(clinicas);
    usuarios.agregar(
      crearUsuarioDePrueba({
        email: 'ajeno@otra.co',
        clinica: { id: 'otra-clinica', estado: 'ACTIVA', zonaHoraria: 'America/Bogota' },
        sedes: [b],
      }),
    );
    await expect(
      servicio.cambiarEstadoSede(actor, b, { activa: false, version: 1 }),
    ).resolves.toMatchObject({ activa: false });
  });

  it('BR-001: la última sede activa no se desactiva aunque ningún usuario dependa de ella', async () => {
    const { servicio, actor, clinicas, clinica } = armar('PRO');
    clinicas.agregarSedes(clinica.id, 1);
    const [unica] = idsDeSedes(clinicas);
    await expect(
      servicio.cambiarEstadoSede(actor, unica, { activa: false, version: 1 }),
    ).rejects.toMatchObject({
      codigo: 'USUARIO_SIN_SEDES',
      message: 'La clínica debe conservar al menos una sede activa.',
    });
    expect(clinicas.sedes.get(unica)?.activa).toBe(true);
  });

  it('SC-002: ninguna secuencia de desactivaciones deja la clínica sin sedes activas', async () => {
    const { servicio, actor, clinicas, clinica } = armar('PRO');
    clinicas.agregarSedes(clinica.id, 4);
    for (let vuelta = 0; vuelta < 2; vuelta += 1) {
      for (const id of idsDeSedes(clinicas)) {
        const version = clinicas.sedes.get(id)!.version;
        await servicio
          .cambiarEstadoSede(actor, id, { activa: false, version })
          .catch(() => undefined);
        expect([...clinicas.sedes.values()].filter((s) => s.activa).length).toBeGreaterThanOrEqual(
          1,
        );
      }
    }
  });
});

describe('US2 · Datos de la clínica', () => {
  it('obtener entrega los datos editables, el plan de solo lectura y la versión, sin NIT ni razón social', async () => {
    const { servicio, actor } = armar('PRO');
    const v = await servicio.obtenerClinica(actor);
    expect(v).toMatchObject({
      nombreComercial: 'Clínica',
      zonaHoraria: 'America/Bogota',
      plan: 'PRO',
      telefono: null,
      version: 1,
      actualizadoEn: expect.stringMatching(/-05:00$/),
    });
    expect(v).not.toHaveProperty('nit');
    expect(v).not.toHaveProperty('razonSocial');
  });

  it('Cambio de zona horaria: la clínica queda con la zona nueva y los usuarios la leen en su siguiente sesión', async () => {
    const { servicio, actor, usuarios, usuario } = armar();
    const u = usuario([]);
    const r = await servicio.actualizarClinica(actor, {
      nombreComercial: 'Patitas Felices',
      telefono: '605 4210000',
      zonaHoraria: 'Asia/Tokyo',
      version: 1,
    });
    expect(r).toMatchObject({
      nombreComercial: 'Patitas Felices',
      telefono: '605 4210000',
      zonaHoraria: 'Asia/Tokyo',
      version: 2,
      actualizadoEn: expect.stringMatching(/\+09:00$/),
    });
    expect(usuarios.actual(u.id).clinica?.zonaHoraria).toBe('Asia/Tokyo');
  });

  it('ZONA_HORARIA_INVALIDA: zona inexistente, en minúsculas o vacía; no guarda nada', async () => {
    const { servicio, actor, clinicas, clinica } = armar();
    for (const zonaHoraria of ['Marte/Olimpo', 'america/bogota', '']) {
      await expect(
        servicio.actualizarClinica(actor, { nombreComercial: 'X', zonaHoraria, version: 1 }),
      ).rejects.toMatchObject({ codigo: 'ZONA_HORARIA_INVALIDA', http: 400 });
    }
    expect(clinicas.filas.get(clinica.id)?.clinica.version).toBe(1);
  });

  it('VERSION_EN_CONFLICTO: versión vieja o alguien se adelanta; no pisa el cambio', async () => {
    const { servicio, actor, clinicas } = armar();
    await expect(
      servicio.actualizarClinica(actor, { nombreComercial: 'X', zonaHoraria: 'UTC', version: 9 }),
    ).rejects.toMatchObject({ codigo: 'VERSION_EN_CONFLICTO' });
    clinicas.conflictosPendientes = 1;
    await expect(
      servicio.actualizarClinica(actor, { nombreComercial: 'X', zonaHoraria: 'UTC', version: 1 }),
    ).rejects.toMatchObject({ codigo: 'VERSION_EN_CONFLICTO' });
    expect((await servicio.obtenerClinica(actor)).nombreComercial).toBe('Clínica');
  });

  it('NIT no editable: guardar los datos no cambia el NIT, la razón social, el plan ni el estado', async () => {
    const { servicio, actor, clinicas, clinica } = armar('PRO');
    await servicio.actualizarClinica(actor, {
      nombreComercial: 'Nuevo nombre',
      zonaHoraria: 'America/Lima',
      version: 1,
    });
    expect(clinicas.filas.get(clinica.id)?.clinica).toMatchObject({
      nit: clinica.nit,
      razonSocial: clinica.razonSocial,
      plan: 'PRO',
      estado: 'ACTIVA',
    });
    expect(clinicas.autoresDe(clinica.id).actualizadoPor).toBe(ADMIN_ID);
  });

  it('El cambio de zona horaria no reescribe lo ya guardado: los instantes de las sedes no se tocan', async () => {
    const { servicio, actor, clinicas, clinica } = armar();
    clinicas.agregarSedes(clinica.id, 1);
    const [id] = idsDeSedes(clinicas);
    const antes = { ...clinicas.sedes.get(id)! };
    await servicio.actualizarClinica(actor, {
      nombreComercial: 'X',
      zonaHoraria: 'Asia/Tokyo',
      version: 1,
    });
    expect(clinicas.sedes.get(id)).toEqual(antes);
  });
});
