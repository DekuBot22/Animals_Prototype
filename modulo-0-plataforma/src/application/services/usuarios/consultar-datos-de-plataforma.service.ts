// Feature M0-005
// S-M0-01 Consultar datos de plataforma (US1): usuarios por rol, sedes y datos de la clínica.
// Solo lectura (BR-001): ninguna operación abre transacción ni escribe. La clínica sale siempre del
// token (NFR-002); el acceso a datos filtra por ella, así que nunca salen datos de otra clínica.
import { ClinicaNoEncontradaError } from '../../../domain/errors/clinica-no-encontrada.error';
import { DatosInvalidosError, ProhibidoError } from '../../../domain/errors/error-dominio';
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import { ResumenUsuario } from '../../../domain/model/usuarios/resumen-usuario';
import { ROLES_ASIGNABLES } from '../../../domain/model/usuarios/usuario';
import type {
  ClinicaDePlataforma,
  ConsultarDatosDePlataformaUseCase,
  FiltroUsuariosDePlataforma,
  SedeDePlataforma,
  UsuarioDePlataforma,
} from '../../../domain/ports/in/usuarios/consultar-datos-de-plataforma.use-case';
import type { ClinicaRepositoryPort } from '../../../domain/ports/out/clinicas/clinica.repository.port';
import type { SedeRepositoryPort } from '../../../domain/ports/out/clinicas/sede.repository.port';
import type { UsuarioRepositoryPort } from '../../../domain/ports/out/usuarios/usuario.repository.port';

export class ConsultarDatosDePlataformaService implements ConsultarDatosDePlataformaUseCase {
  constructor(
    private readonly clinicas: ClinicaRepositoryPort,
    private readonly sedes: SedeRepositoryPort,
    private readonly usuarios: UsuarioRepositoryPort,
  ) {}

  async consultarUsuarios(
    actor: UsuarioAutenticado,
    filtro: FiltroUsuariosDePlataforma,
  ): Promise<{ items: UsuarioDePlataforma[] }> {
    const clinicaId = this.clinicaIdDe(actor);
    // Caso límite: sin rol no se entrega la lista completa por error.
    const rol = filtro.rol?.trim() ?? '';
    if (rol === '') {
      throw new DatosInvalidosError([{ campo: 'rol', problema: 'El rol es obligatorio' }]);
    }
    if (!(ROLES_ASIGNABLES as readonly string[]).includes(rol)) {
      throw new DatosInvalidosError([
        { campo: 'rol', problema: `Debe ser uno de: ${ROLES_ASIGNABLES.join(', ')}` },
      ]);
    }
    const leidos = await this.usuarios.listarPorRol(clinicaId, {
      rol,
      sedeId: filtro.sedeId,
      // Caso límite: los inactivos solo aparecen si se piden expresamente.
      activo: filtro.activo ?? true,
    });
    return {
      items: leidos.map(({ usuario }) => {
        const resumen = ResumenUsuario.desde(usuario);
        return {
          usuarioId: resumen.usuarioId,
          nombre: resumen.nombre,
          email: resumen.email,
          roles: [...resumen.roles],
          sedes: [...resumen.sedes],
          tarjetaProfesional: resumen.tarjetaProfesional,
          activo: resumen.activo,
        };
      }),
    };
  }

  async consultarSedes(
    actor: UsuarioAutenticado,
    filtro: { activa?: boolean },
  ): Promise<{ items: SedeDePlataforma[] }> {
    const clinicaId = this.clinicaIdDe(actor);
    const leidas = await this.sedes.listar(clinicaId);
    return {
      items: leidas
        .map((l) => l.sede)
        .filter((sede) => filtro.activa === undefined || sede.activa === filtro.activa)
        .map((sede) => ({
          sedeId: sede.id,
          nombre: sede.nombre,
          // El contrato las declara `string`: una sede sin dato sale con texto vacío.
          ciudad: sede.ciudad ?? '',
          direccion: sede.direccion ?? '',
          telefono: sede.telefono,
          activa: sede.activa,
        })),
    };
  }

  async consultarClinica(actor: UsuarioAutenticado): Promise<ClinicaDePlataforma> {
    const ficha = await this.clinicas.buscarFicha(this.clinicaIdDe(actor));
    if (!ficha) throw new ClinicaNoEncontradaError();
    const { clinica } = ficha;
    return {
      clinicaId: clinica.id,
      nombreComercial: clinica.nombreComercial,
      razonSocial: clinica.razonSocial,
      nit: clinica.nit,
      zonaHoraria: clinica.zonaHoraria,
      plan: clinica.plan,
    };
  }

  /** Un token sin clínica (superadministrador) no consulta datos de una clínica. */
  private clinicaIdDe(actor: UsuarioAutenticado): string {
    if (!actor.clinicaId) throw new ProhibidoError();
    return actor.clinicaId;
  }
}
