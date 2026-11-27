// Feature M0-001
// Casos de uso de identidad con puertos simulados (en memoria): sin Nest, sin Prisma, sin firma real.
import { AutorizarAppService } from '../../../src/application/services/identidad/autorizar-app.service';
import { CambiarContrasenaService } from '../../../src/application/services/identidad/cambiar-contrasena.service';
import { CanjearCodigoService } from '../../../src/application/services/identidad/canjear-codigo.service';
import { CerrarSesionService } from '../../../src/application/services/identidad/cerrar-sesion.service';
import { claimsDe } from '../../../src/application/services/identidad/emitir-sesion';
import { ConsultarUsuarioActualService } from '../../../src/application/services/identidad/consultar-usuario-actual.service';
import { IniciarSesionService } from '../../../src/application/services/identidad/iniciar-sesion.service';
import { AppsPermitidas } from '../../../src/domain/model/identidad/apps-permitidas';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { TransaccionMemoria } from '../../support/dobles';
import {
  CodigoAutorizacionMemoria,
  CONTRASENA_DE_PRUEBA,
  crearUsuarioDePrueba,
  EmisorTokenFalso,
  GeneradorSecretosFalso,
  HasheadorFalso,
  RelojControlable,
  SesionSsoMemoria,
  UsuarioIdentidadMemoria,
} from '../../support/identidad-memoria';
import { CLINICA_A, SEDE_1, SEDE_2 } from '../../support/tokens';

function montar() {
  const usuarios = new UsuarioIdentidadMemoria();
  const sesiones = new SesionSsoMemoria();
  const codigos = new CodigoAutorizacionMemoria();
  const hasheador = new HasheadorFalso();
  const emisor = new EmisorTokenFalso();
  const secretos = new GeneradorSecretosFalso();
  const reloj = new RelojControlable(new Date('2026-12-01T15:00:00-05:00'));
  const transaccion = new TransaccionMemoria();
  transaccion.registrar(usuarios);
  transaccion.registrar(sesiones as unknown as { guardar(): () => void });
  const iniciarSesion = new IniciarSesionService(
    transaccion,
    usuarios,
    sesiones,
    hasheador,
    emisor,
    secretos,
    reloj,
  );
  return {
    usuarios,
    sesiones,
    codigos,
    hasheador,
    emisor,
    secretos,
    reloj,
    transaccion,
    iniciarSesion,
  };
}

const actorDe = (u: ReturnType<typeof crearUsuarioDePrueba>): UsuarioAutenticado => ({
  usuarioId: u.id,
  clinicaId: u.clinicaId,
  nombre: u.nombre,
  roles: u.roles,
  sedes: u.sedes,
  zonaHoraria: u.zonaHoraria,
});

describe('IniciarSesionService', () => {
  it('con credenciales correctas emite la sesión con roles, sedes y zona de la clínica', async () => {
    const { usuarios, iniciarSesion, emisor, sesiones } = montar();
    const usuario = usuarios.agregar(crearUsuarioDePrueba());

    const r = await iniciarSesion.ejecutar({
      email: usuario.email,
      contrasena: CONTRASENA_DE_PRUEBA,
    });

    expect(r.respuesta).toMatchObject({
      tipo: 'Bearer',
      usuario: {
        usuarioId: usuario.id,
        clinicaId: CLINICA_A,
        roles: ['ADMIN_CLINICA'],
        sedes: [SEDE_1, SEDE_2],
      },
    });
    expect(r.respuesta.expiraEn).toMatch(/-05:00$/);
    expect(emisor.emitidos[0].claims).toEqual({
      sub: usuario.id,
      clinicaId: CLINICA_A,
      nombre: 'Ana Pérez',
      roles: ['ADMIN_CLINICA'],
      sedes: [SEDE_1, SEDE_2],
      zonaHoraria: 'America/Bogota',
    });
    expect(sesiones.sesiones.get(r.sesionNavegador.id)).toBeDefined();
  });

  it('compara el correo sin distinguir mayúsculas ni espacios', async () => {
    const { usuarios, iniciarSesion } = montar();
    const usuario = usuarios.agregar(crearUsuarioDePrueba());
    await expect(
      iniciarSesion.ejecutar({ email: '  ANA@patitas.CO ', contrasena: CONTRASENA_DE_PRUEBA }),
    ).resolves.toBeDefined();
    expect(usuario.email).toBe('ana@patitas.co');
  });

  it('un correo que no existe da CREDENCIALES_INVALIDAS y gasta el mismo tiempo de comparación', async () => {
    const { iniciarSesion, hasheador } = montar();
    await expect(
      iniciarSesion.ejecutar({ email: 'nadie@patitas.co', contrasena: 'x' }),
    ).rejects.toMatchObject({ codigo: 'CREDENCIALES_INVALIDAS' });
    expect(hasheador.falsas).toBe(1);
  });

  it('una contraseña incorrecta suma un intento y ese intento se conserva aunque el caso de uso lance', async () => {
    const { usuarios, iniciarSesion } = montar();
    const usuario = usuarios.agregar(crearUsuarioDePrueba());
    await expect(
      iniciarSesion.ejecutar({ email: usuario.email, contrasena: 'incorrecta1' }),
    ).rejects.toMatchObject({ codigo: 'CREDENCIALES_INVALIDAS', http: 401 });
    // La transacción de la prueba revierte si el trabajo lanza: el intento persistió porque el
    // fallo se devuelve como resultado y se lanza después de confirmar.
    expect(usuarios.actual(usuario.id).intentosFallidos).toBe(1);
  });

  it('el quinto fallo seguido bloquea 15 minutos y responde USUARIO_BLOQUEADO', async () => {
    const { usuarios, iniciarSesion, reloj } = montar();
    const usuario = usuarios.agregar(crearUsuarioDePrueba({ intentosFallidos: 4 }));
    await expect(
      iniciarSesion.ejecutar({ email: usuario.email, contrasena: 'incorrecta1' }),
    ).rejects.toMatchObject({ codigo: 'USUARIO_BLOQUEADO', http: 401 });
    expect(usuarios.actual(usuario.id).bloqueadoHasta).toEqual(
      new Date(reloj.ahora().getTime() + 15 * 60_000),
    );
  });

  it('bloqueado: ni la contraseña correcta entra y ni siquiera se compara', async () => {
    const { usuarios, iniciarSesion, hasheador, reloj } = montar();
    const usuario = usuarios.agregar(
      crearUsuarioDePrueba({
        intentosFallidos: 5,
        bloqueadoHasta: new Date(reloj.ahora().getTime() + 60_000),
      }),
    );
    await expect(
      iniciarSesion.ejecutar({ email: usuario.email, contrasena: CONTRASENA_DE_PRUEBA }),
    ).rejects.toMatchObject({ codigo: 'USUARIO_BLOQUEADO' });
    expect(hasheador.comparaciones).toEqual([]);
  });

  it('pasado el bloqueo entra de nuevo y el conteo vuelve a cero', async () => {
    const { usuarios, iniciarSesion, reloj } = montar();
    const usuario = usuarios.agregar(
      crearUsuarioDePrueba({
        intentosFallidos: 5,
        bloqueadoHasta: new Date(reloj.ahora().getTime() + 15 * 60_000),
      }),
    );
    reloj.avanzarMinutos(15);
    await iniciarSesion.ejecutar({ email: usuario.email, contrasena: CONTRASENA_DE_PRUEBA });
    expect(usuarios.actual(usuario.id)).toMatchObject({
      intentosFallidos: 0,
      bloqueadoHasta: null,
    });
  });

  it('después del bloqueo vencido un fallo cuenta como el primero', async () => {
    const { usuarios, iniciarSesion, reloj } = montar();
    const usuario = usuarios.agregar(
      crearUsuarioDePrueba({
        intentosFallidos: 5,
        bloqueadoHasta: new Date(reloj.ahora().getTime() + 15 * 60_000),
      }),
    );
    reloj.avanzarMinutos(16);
    await expect(
      iniciarSesion.ejecutar({ email: usuario.email, contrasena: 'incorrecta1' }),
    ).rejects.toMatchObject({ codigo: 'CREDENCIALES_INVALIDAS' });
    expect(usuarios.actual(usuario.id).intentosFallidos).toBe(1);
  });

  it('inactivo con la contraseña correcta → USUARIO_INACTIVO; con la incorrecta → CREDENCIALES_INVALIDAS', async () => {
    const { usuarios, iniciarSesion } = montar();
    const usuario = usuarios.agregar(crearUsuarioDePrueba({ activo: false }));
    await expect(
      iniciarSesion.ejecutar({ email: usuario.email, contrasena: CONTRASENA_DE_PRUEBA }),
    ).rejects.toMatchObject({ codigo: 'USUARIO_INACTIVO' });
    await expect(
      iniciarSesion.ejecutar({ email: usuario.email, contrasena: 'incorrecta1' }),
    ).rejects.toMatchObject({ codigo: 'CREDENCIALES_INVALIDAS' });
  });

  it('clínica suspendida con la contraseña correcta → CLINICA_SUSPENDIDA y no crea sesión de navegador', async () => {
    const { usuarios, iniciarSesion, sesiones } = montar();
    const usuario = usuarios.agregar(
      crearUsuarioDePrueba({
        clinica: { id: CLINICA_A, estado: 'SUSPENDIDA', zonaHoraria: 'America/Bogota' },
      }),
    );
    await expect(
      iniciarSesion.ejecutar({ email: usuario.email, contrasena: CONTRASENA_DE_PRUEBA }),
    ).rejects.toMatchObject({ codigo: 'CLINICA_SUSPENDIDA', http: 403 });
    expect(sesiones.sesiones.size).toBe(0);
  });

  it('el token de un veterinario lleva su tarjeta profesional; el de otro rol no', async () => {
    const { usuarios, iniciarSesion, emisor } = montar();
    const vet = usuarios.agregar(
      crearUsuarioDePrueba({
        email: 'vet@patitas.co',
        roles: ['VETERINARIO'],
        tarjetaProfesional: 'TP-1',
      }),
    );
    const cajero = usuarios.agregar(
      crearUsuarioDePrueba({
        email: 'caja@patitas.co',
        roles: ['CAJERO'],
        tarjetaProfesional: 'TP-2',
      }),
    );
    await iniciarSesion.ejecutar({ email: vet.email, contrasena: CONTRASENA_DE_PRUEBA });
    await iniciarSesion.ejecutar({ email: cajero.email, contrasena: CONTRASENA_DE_PRUEBA });
    expect(emisor.emitidos[0].claims.tarjetaProfesional).toBe('TP-1');
    expect(emisor.emitidos[1].claims).not.toHaveProperty('tarjetaProfesional');
  });

  it('primer ingreso: la sesión y el token traen debeCambiarContrasena = true', async () => {
    const { usuarios, iniciarSesion, emisor } = montar();
    const usuario = usuarios.agregar(crearUsuarioDePrueba({ debeCambiarContrasena: true }));
    const r = await iniciarSesion.ejecutar({
      email: usuario.email,
      contrasena: CONTRASENA_DE_PRUEBA,
    });
    expect(r.respuesta.usuario.debeCambiarContrasena).toBe(true);
    expect(emisor.emitidos[0].claims.debeCambiarContrasena).toBe(true);
  });

  it('superadministrador: sin clínica ni sedes en el token', async () => {
    const { usuarios, iniciarSesion, emisor } = montar();
    const admin = usuarios.agregar(
      crearUsuarioDePrueba({ clinica: null, roles: ['SUPERADMIN'], sedes: [] }),
    );
    const r = await iniciarSesion.ejecutar({
      email: admin.email,
      contrasena: CONTRASENA_DE_PRUEBA,
    });
    expect(r.respuesta.usuario).toMatchObject({ clinicaId: null, sedes: [] });
    expect(emisor.emitidos[0].claims).toMatchObject({
      clinicaId: null,
      sedes: [],
      roles: ['SUPERADMIN'],
    });
  });
});

describe('claimsDe', () => {
  it('solo marca debeCambiarContrasena cuando es true', () => {
    expect(claimsDe(crearUsuarioDePrueba())).not.toHaveProperty('debeCambiarContrasena');
    expect(claimsDe(crearUsuarioDePrueba({ debeCambiarContrasena: true }))).toHaveProperty(
      'debeCambiarContrasena',
      true,
    );
  });
});

describe('ConsultarUsuarioActualService', () => {
  it('devuelve los datos de la sesión y el correo y la bandera al momento', async () => {
    const { usuarios } = montar();
    const usuario = usuarios.agregar(crearUsuarioDePrueba({ debeCambiarContrasena: true }));
    const servicio = new ConsultarUsuarioActualService(usuarios);
    await expect(servicio.ejecutar(actorDe(usuario))).resolves.toEqual({
      usuarioId: usuario.id,
      nombre: 'Ana Pérez',
      email: 'ana@patitas.co',
      clinicaId: CLINICA_A,
      roles: ['ADMIN_CLINICA'],
      sedes: [SEDE_1, SEDE_2],
      zonaHoraria: 'America/Bogota',
      debeCambiarContrasena: true,
    });
  });

  it('un usuario desactivado conserva el acceso mientras su sesión sea vigente', async () => {
    const { usuarios } = montar();
    const usuario = usuarios.agregar(crearUsuarioDePrueba({ activo: false }));
    await expect(
      new ConsultarUsuarioActualService(usuarios).ejecutar(actorDe(usuario)),
    ).resolves.toBeDefined();
  });

  it('un usuario que ya no existe, o de otra clínica, → NO_AUTENTICADO', async () => {
    const { usuarios } = montar();
    const usuario = usuarios.agregar(crearUsuarioDePrueba());
    const servicio = new ConsultarUsuarioActualService(usuarios);
    await expect(
      servicio.ejecutar({ ...actorDe(usuario), usuarioId: 'otro' }),
    ).rejects.toMatchObject({
      codigo: 'NO_AUTENTICADO',
    });
    await expect(
      servicio.ejecutar({ ...actorDe(usuario), clinicaId: 'otra-clinica' }),
    ).rejects.toMatchObject({ codigo: 'NO_AUTENTICADO' });
  });
});

describe('AutorizarAppService y CanjearCodigoService', () => {
  const VOLVER_A = 'http://localhost:5171/sala';

  async function conSesion(cambios: Parameters<typeof crearUsuarioDePrueba>[0] = {}) {
    const m = montar();
    const usuario = m.usuarios.agregar(crearUsuarioDePrueba(cambios));
    const login = await m.iniciarSesion.ejecutar({
      email: usuario.email,
      contrasena: CONTRASENA_DE_PRUEBA,
    });
    const autorizar = new AutorizarAppService(
      new AppsPermitidas(['http://localhost:5171']),
      m.sesiones,
      m.usuarios,
      m.codigos,
      m.secretos,
      m.reloj,
    );
    const canjear = new CanjearCodigoService(m.codigos, m.usuarios, m.emisor, m.secretos, m.reloj);
    return { ...m, usuario, sesionId: login.sesionNavegador.id, autorizar, canjear };
  }

  it('con sesión vigente entrega un código de un solo uso en la URL de retorno', async () => {
    const { autorizar, sesionId, codigos, secretos } = await conSesion();
    const r = await autorizar.ejecutar({ volverA: VOLVER_A, sesionNavegadorId: sesionId });
    expect(r.tipo).toBe('CODIGO');
    const codigo = new URL((r as { url: string }).url).searchParams.get('codigo')!;
    expect(codigos.codigos.has(secretos.hashear(codigo))).toBe(true);
    // Solo se guarda el hash: el código en claro no está en ninguna llave.
    expect([...codigos.codigos.keys()]).not.toContain(codigo);
  });

  it('sin sesión, con la sesión vencida o revocada → LOGIN', async () => {
    const { autorizar, sesionId, sesiones, reloj, usuario } = await conSesion();
    await expect(autorizar.ejecutar({ volverA: VOLVER_A })).resolves.toEqual({ tipo: 'LOGIN' });
    await expect(
      autorizar.ejecutar({ volverA: VOLVER_A, sesionNavegadorId: 'desconocida' }),
    ).resolves.toEqual({ tipo: 'LOGIN' });
    await sesiones.revocar(sesionId, usuario.id, usuario.clinicaId, reloj.ahora());
    await expect(
      autorizar.ejecutar({ volverA: VOLVER_A, sesionNavegadorId: sesionId }),
    ).resolves.toEqual({ tipo: 'LOGIN' });
  });

  it('una sesión de navegador de 8 horas vence', async () => {
    const { autorizar, sesionId, reloj } = await conSesion();
    reloj.avanzarMinutos(8 * 60);
    await expect(
      autorizar.ejecutar({ volverA: VOLVER_A, sesionNavegadorId: sesionId }),
    ).resolves.toEqual({ tipo: 'LOGIN' });
  });

  it('valida la URL de retorno antes que la sesión', async () => {
    const { autorizar, sesionId, codigos } = await conSesion();
    await expect(
      autorizar.ejecutar({ volverA: 'https://malo.example/', sesionNavegadorId: sesionId }),
    ).rejects.toMatchObject({ codigo: 'VOLVER_A_NO_PERMITIDO', http: 400 });
    expect(codigos.codigos.size).toBe(0);
  });

  it('un usuario desactivado o de una clínica suspendida ya no obtiene código por el inicio único', async () => {
    const { autorizar, sesionId, usuarios, usuario } = await conSesion();
    usuarios.agregar(crearUsuarioDePrueba({ id: usuario.id, email: usuario.email, activo: false }));
    await expect(
      autorizar.ejecutar({ volverA: VOLVER_A, sesionNavegadorId: sesionId }),
    ).resolves.toEqual({ tipo: 'LOGIN' });
  });

  async function codigoDe(c: Awaited<ReturnType<typeof conSesion>>): Promise<string> {
    const r = await c.autorizar.ejecutar({ volverA: VOLVER_A, sesionNavegadorId: c.sesionId });
    return new URL((r as { url: string }).url).searchParams.get('codigo')!;
  }

  it('canjear el código entrega la sesión del usuario, una sola vez', async () => {
    const c = await conSesion({ roles: ['VETERINARIO'], tarjetaProfesional: 'TP-3' });
    const codigo = await codigoDe(c);
    const r = await c.canjear.ejecutar(codigo);
    expect(r.usuario).toMatchObject({ usuarioId: c.usuario.id, roles: ['VETERINARIO'] });
    expect(c.emisor.emitidos.at(-1)!.claims.tarjetaProfesional).toBe('TP-3');
    await expect(c.canjear.ejecutar(codigo)).rejects.toMatchObject({
      codigo: 'CODIGO_AUTORIZACION_INVALIDO',
      http: 400,
    });
  });

  it('un código vencido a los 60 segundos o inexistente se rechaza', async () => {
    const c = await conSesion();
    const codigo = await codigoDe(c);
    c.reloj.avanzarSegundos(60);
    await expect(c.canjear.ejecutar(codigo)).rejects.toMatchObject({
      codigo: 'CODIGO_AUTORIZACION_INVALIDO',
    });
    await expect(c.canjear.ejecutar('no-existe')).rejects.toMatchObject({
      codigo: 'CODIGO_AUTORIZACION_INVALIDO',
    });
  });

  it('canjear aplica las reglas de iniciar sesión: usuario inactivo → USUARIO_INACTIVO', async () => {
    const c = await conSesion();
    const codigo = await codigoDe(c);
    c.usuarios.agregar(
      crearUsuarioDePrueba({ id: c.usuario.id, email: c.usuario.email, activo: false }),
    );
    await expect(c.canjear.ejecutar(codigo)).rejects.toMatchObject({ codigo: 'USUARIO_INACTIVO' });
  });
});

describe('CerrarSesionService', () => {
  it('revoca la sesión de navegador del usuario y no la de otro', async () => {
    const m = montar();
    const ana = m.usuarios.agregar(crearUsuarioDePrueba({ email: 'ana@patitas.co' }));
    const beto = m.usuarios.agregar(crearUsuarioDePrueba({ email: 'beto@patitas.co' }));
    const loginAna = await m.iniciarSesion.ejecutar({
      email: ana.email,
      contrasena: CONTRASENA_DE_PRUEBA,
    });
    const servicio = new CerrarSesionService(m.sesiones, m.reloj);

    await servicio.ejecutar(actorDe(beto), loginAna.sesionNavegador.id);
    expect(m.sesiones.revocadas.size).toBe(0);
    await servicio.ejecutar(actorDe(ana), loginAna.sesionNavegador.id);
    expect(m.sesiones.revocadas.has(loginAna.sesionNavegador.id)).toBe(true);
  });

  it('sin cookie no hace nada', async () => {
    const m = montar();
    const ana = m.usuarios.agregar(crearUsuarioDePrueba());
    await expect(
      new CerrarSesionService(m.sesiones, m.reloj).ejecutar(actorDe(ana)),
    ).resolves.toBeUndefined();
  });
});

describe('CambiarContrasenaService', () => {
  const nueva = 'NuevaClave2026';

  function montarCambio(cambios: Parameters<typeof crearUsuarioDePrueba>[0] = {}) {
    const m = montar();
    const usuario = m.usuarios.agregar(crearUsuarioDePrueba(cambios));
    return {
      ...m,
      usuario,
      servicio: new CambiarContrasenaService(m.transaccion, m.usuarios, m.hasheador),
    };
  }

  it('guarda solo el hash de la nueva y apaga debeCambiarContrasena', async () => {
    const { servicio, usuarios, usuario } = montarCambio({ debeCambiarContrasena: true });
    await servicio.ejecutar(actorDe(usuario), {
      contrasenaActual: CONTRASENA_DE_PRUEBA,
      contrasenaNueva: nueva,
    });
    expect(usuarios.actual(usuario.id)).toMatchObject({
      contrasenaHash: `hash:${nueva}`,
      debeCambiarContrasena: false,
    });
    expect(JSON.stringify([...usuarios.usuarios.values()])).not.toContain(`"${nueva}"`);
  });

  it('una nueva débil se rechaza antes de tocar nada', async () => {
    const { servicio, usuarios, usuario, hasheador } = montarCambio();
    await expect(
      servicio.ejecutar(actorDe(usuario), {
        contrasenaActual: CONTRASENA_DE_PRUEBA,
        contrasenaNueva: 'corta1',
      }),
    ).rejects.toMatchObject({ codigo: 'CONTRASENA_DEBIL', http: 400 });
    expect(usuarios.guardados).toEqual([]);
    expect(hasheador.comparaciones).toEqual([]);
  });

  it('con la actual equivocada → CONTRASENA_ACTUAL_INCORRECTA y no cambia nada', async () => {
    const { servicio, usuarios, usuario } = montarCambio();
    await expect(
      servicio.ejecutar(actorDe(usuario), {
        contrasenaActual: 'noEsEsta123',
        contrasenaNueva: nueva,
      }),
    ).rejects.toMatchObject({ codigo: 'CONTRASENA_ACTUAL_INCORRECTA', http: 400 });
    expect(usuarios.guardados).toEqual([]);
  });

  it('un usuario que ya no existe → NO_AUTENTICADO', async () => {
    const { servicio, usuario } = montarCambio();
    await expect(
      servicio.ejecutar(
        { ...actorDe(usuario), usuarioId: 'fantasma' },
        { contrasenaActual: CONTRASENA_DE_PRUEBA, contrasenaNueva: nueva },
      ),
    ).rejects.toMatchObject({ codigo: 'NO_AUTENTICADO' });
  });
});
