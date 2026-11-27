// Feature M0-001
// Dobles en memoria de los puertos de identidad: las pruebas unitarias y e2e no usan Prisma.
import { CodigoAutorizacion } from '../../src/domain/model/identidad/codigo-autorizacion';
import { SesionNavegador } from '../../src/domain/model/identidad/sesion-navegador';
import { Usuario, type DatosUsuario } from '../../src/domain/model/identidad/usuario';
import type { ClaimsSesion, Jwks } from '../../src/domain/model/identidad/respuesta-sesion';
import type { CodigoAutorizacionRepositoryPort } from '../../src/domain/ports/out/identidad/codigo-autorizacion.repository.port';
import type {
  EmisorTokenPort,
  TokenEmitido,
} from '../../src/domain/ports/out/identidad/emisor-token.port';
import type { GeneradorSecretosPort } from '../../src/domain/ports/out/identidad/generador-secretos.port';
import type { HasheadorContrasenaPort } from '../../src/domain/ports/out/identidad/hasheador-contrasena.port';
import type { RelojPort } from '../../src/domain/ports/out/identidad/reloj.port';
import type { SesionSsoRepositoryPort } from '../../src/domain/ports/out/identidad/sesion-sso.repository.port';
import type { UsuarioIdentidadRepositoryPort } from '../../src/domain/ports/out/identidad/usuario-identidad.repository.port';
import type { ContextoTransaccion } from '../../src/domain/ports/out/transaccion.port';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { CLINICA_A, SEDE_1, SEDE_2 } from './tokens';

export const CLINICA_B_SUSPENDIDA = '55555555-5555-4555-8555-555555555555';
export const CONTRASENA_DE_PRUEBA = 'Contrasena123';

export function crearUsuarioDePrueba(cambios: Partial<DatosUsuario> = {}): Usuario {
  return new Usuario({
    id: randomUUID(),
    clinica: { id: CLINICA_A, estado: 'ACTIVA', zonaHoraria: 'America/Bogota' },
    email: 'ana@patitas.co',
    nombre: 'Ana Pérez',
    contrasenaHash: `hash:${CONTRASENA_DE_PRUEBA}`,
    roles: ['ADMIN_CLINICA'],
    tarjetaProfesional: null,
    activo: true,
    debeCambiarContrasena: false,
    intentosFallidos: 0,
    bloqueadoHasta: null,
    sedes: [SEDE_1, SEDE_2],
    ...cambios,
  });
}

/** Reloj que las pruebas mueven a voluntad (arranca en el instante real). */
export class RelojControlable implements RelojPort {
  constructor(private instante: Date = new Date()) {}

  ahora(): Date {
    return new Date(this.instante.getTime());
  }

  avanzarMinutos(minutos: number): void {
    this.instante = new Date(this.instante.getTime() + minutos * 60_000);
  }

  avanzarSegundos(segundos: number): void {
    this.instante = new Date(this.instante.getTime() + segundos * 1000);
  }
}

/** Hash de mentira, rápido y determinista, para las pruebas unitarias del caso de uso. */
export class HasheadorFalso implements HasheadorContrasenaPort {
  comparaciones: string[] = [];
  falsas = 0;

  async hashear(contrasena: string): Promise<string> {
    return `hash:${contrasena}`;
  }

  async comparar(contrasena: string, hash: string): Promise<boolean> {
    this.comparaciones.push(contrasena);
    return hash === `hash:${contrasena}`;
  }

  async compararConHashFalso(): Promise<void> {
    this.falsas += 1;
  }
}

export class GeneradorSecretosFalso implements GeneradorSecretosPort {
  private contador = 0;

  nuevoId(): string {
    this.contador += 1;
    return `00000000-0000-4000-8000-${String(this.contador).padStart(12, '0')}`;
  }

  nuevoCodigo(): string {
    this.contador += 1;
    return `codigo-${this.contador}`;
  }

  hashear(codigo: string): string {
    return createHash('sha256').update(codigo).digest('hex');
  }
}

/** Emisor falso: el "token" es el JSON de los claims (las pruebas unitarias no firman). */
export class EmisorTokenFalso implements EmisorTokenPort {
  emitidos: Array<{ claims: ClaimsSesion; ahora: Date }> = [];

  async emitir(claims: ClaimsSesion, ahora: Date): Promise<TokenEmitido> {
    this.emitidos.push({ claims, ahora });
    return {
      token: `token-${randomBytes(4).toString('hex')}`,
      expiraEn: new Date(ahora.getTime() + 60 * 60_000),
    };
  }

  async claves(): Promise<Jwks> {
    return { keys: [] };
  }
}

export class UsuarioIdentidadMemoria implements UsuarioIdentidadRepositoryPort {
  usuarios = new Map<string, Usuario>();
  /** Registro de cada guardado (para comprobar qué se persistió). */
  guardados: Array<'INTENTOS' | 'CONTRASENA'> = [];

  agregar(usuario: Usuario): Usuario {
    this.usuarios.set(usuario.id, usuario);
    return usuario;
  }

  /** Para `TransaccionMemoria.registrar`: copia y restaura el almacén. */
  guardar(): () => void {
    const copia = new Map(this.usuarios);
    return () => {
      this.usuarios = copia;
    };
  }

  async bloquearPorEmail(email: string, _tx: ContextoTransaccion): Promise<Usuario | null> {
    return [...this.usuarios.values()].find((u) => u.email === email) ?? null;
  }

  async buscarPorId(usuarioId: string, clinicaId: string | null): Promise<Usuario | null> {
    const usuario = this.usuarios.get(usuarioId);
    return usuario && usuario.clinicaId === clinicaId ? usuario : null;
  }

  async guardarIntentos(usuario: Usuario): Promise<void> {
    this.usuarios.set(usuario.id, usuario);
    this.guardados.push('INTENTOS');
  }

  async guardarContrasena(usuario: Usuario): Promise<void> {
    this.usuarios.set(usuario.id, usuario);
    this.guardados.push('CONTRASENA');
  }

  actual(usuarioId: string): Usuario {
    return this.usuarios.get(usuarioId)!;
  }
}

export class SesionSsoMemoria implements SesionSsoRepositoryPort {
  sesiones = new Map<string, SesionNavegador>();
  revocadas = new Set<string>();

  guardar(): () => void {
    const copia = new Map(this.sesiones);
    return () => {
      this.sesiones = copia;
    };
  }

  async crear(sesion: SesionNavegador): Promise<void> {
    this.sesiones.set(sesion.id, sesion);
  }

  async buscarPorId(id: string): Promise<SesionNavegador | null> {
    const sesion = this.sesiones.get(id);
    if (!sesion) return null;
    return this.revocadas.has(id)
      ? new SesionNavegador({ ...sesion.datos, revocadaEn: new Date(0) })
      : sesion;
  }

  async revocar(
    id: string,
    usuarioId: string,
    clinicaId: string | null,
    _ahora?: Date,
  ): Promise<boolean> {
    const sesion = this.sesiones.get(id);
    if (!sesion || sesion.usuarioId !== usuarioId || sesion.clinicaId !== clinicaId) return false;
    this.revocadas.add(id);
    return true;
  }
}

export class CodigoAutorizacionMemoria implements CodigoAutorizacionRepositoryPort {
  codigos = new Map<string, CodigoAutorizacion>();
  usados = new Set<string>();

  async crear(codigo: CodigoAutorizacion): Promise<void> {
    this.codigos.set(codigo.codigoHash, codigo);
  }

  async consumir(codigoHash: string, ahora: Date): Promise<CodigoAutorizacion | null> {
    const codigo = this.codigos.get(codigoHash);
    if (!codigo || this.usados.has(codigoHash) || !codigo.estaVigente(ahora)) return null;
    this.usados.add(codigoHash);
    return codigo;
  }
}
