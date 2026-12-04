// Feature M1-014
// Caso de uso «Agregar adenda» (US1, FR-001 a FR-004). Cualquier veterinario de la clínica puede
// agregar una adenda (no solo el autor de la atención): el guard valida el rol y aquí se valida que la
// atención exista en la clínica del token, que esté FINALIZADA y el texto, en ese orden (el de M1-009:
// existe → estado → datos). Una atención finalizada ya no cambia, así que no hace falta bloquearla; el
// servicio solo LEE la atención (BR-001) y no publica avisos (FR-004). La hora la pone la base de datos.
import { AdendaSoloFinalizadaError } from '../../../domain/errors/adenda-solo-finalizada.error';
import { AtencionNoEncontradaError } from '../../../domain/errors/atencion-no-encontrada.error';
import { ProhibidoError } from '../../../domain/errors/error-dominio';
import { validarTextoDeAdenda } from '../../../domain/model/clinica/adenda';
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import { fechaConOffset } from '../../../domain/model/shared/fechas';
import type {
  AdendaAgregada,
  AgregarAdendaUseCase,
  ComandoAgregarAdenda,
} from '../../../domain/ports/in/clinica/agregar-adenda.use-case';
import type { AdendaRepositoryPort } from '../../../domain/ports/out/clinica/adenda.repository.port';
import type { AtencionRepositoryPort } from '../../../domain/ports/out/clinica/atencion.repository.port';
import type { GeneradorIdPort } from '../../../domain/ports/out/generador-id.port';

export class AgregarAdendaService implements AgregarAdendaUseCase {
  constructor(
    private readonly atenciones: AtencionRepositoryPort,
    private readonly adendas: AdendaRepositoryPort,
    private readonly generadorId: GeneradorIdPort,
  ) {}

  async agregar(
    actor: UsuarioAutenticado,
    atencionId: string,
    comando: ComandoAgregarAdenda,
  ): Promise<AdendaAgregada> {
    if (!actor.clinicaId) throw new ProhibidoError();
    const clinicaId = actor.clinicaId;

    const atencion = await this.atenciones.buscar(clinicaId, atencionId);
    if (!atencion) throw new AtencionNoEncontradaError();
    if (atencion.estado !== 'FINALIZADA') throw new AdendaSoloFinalizadaError();
    const texto = validarTextoDeAdenda(comando.texto);

    const adenda = await this.adendas.crear({
      id: this.generadorId.nuevoId(),
      clinicaId,
      atencionId,
      texto,
      autorId: actor.usuarioId,
      autorNombre: actor.nombre,
    });
    return { adendaId: adenda.id, creadaEn: fechaConOffset(adenda.creadaEn, actor.zonaHoraria) };
  }
}
