// Feature M1-015
// Caso de uso «Consultar carnet de vacunación» (US1, FR-001 a FR-004): solo lectura, sin transacción
// ni avisos. La clínica sale del token; una mascota de otra clínica «no existe». «Hoy» es el día local
// de la clínica según el reloj inyectado. Sin esquema para la especie el carnet muestra solo lo aplicado.
import { ProhibidoError } from '../../../domain/errors/error-dominio';
import { MascotaNoEncontradaError } from '../../../domain/errors/mascota-no-encontrada.error';
import { Carnet } from '../../../domain/model/clinica/carnet';
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import { fechaConOffset, fechaLocal } from '../../../domain/model/shared/fechas';
import type {
  CarnetVista,
  ConsultarCarnetDeVacunacionUseCase,
} from '../../../domain/ports/in/clinica/consultar-carnet-de-vacunacion.use-case';
import type { EsquemaDosisRepositoryPort } from '../../../domain/ports/out/catalogos/esquema-dosis.repository.port';
import type { EsquemaVacunacionRepositoryPort } from '../../../domain/ports/out/catalogos/esquema-vacunacion.repository.port';
import type { EspecieRepositoryPort } from '../../../domain/ports/out/catalogos/especie.repository.port';
import type { RazaRepositoryPort } from '../../../domain/ports/out/catalogos/raza.repository.port';
import type { VacunaAplicadaRepositoryPort } from '../../../domain/ports/out/clinica/vacuna-aplicada.repository.port';
import type { MascotaRepositoryPort } from '../../../domain/ports/out/registro/mascota.repository.port';
import type { TutorRepositoryPort } from '../../../domain/ports/out/registro/tutor.repository.port';
import type { RelojPort } from '../../../domain/ports/out/reloj.port';

export class ConsultarCarnetDeVacunacionService implements ConsultarCarnetDeVacunacionUseCase {
  constructor(
    private readonly mascotas: MascotaRepositoryPort,
    private readonly tutores: TutorRepositoryPort,
    private readonly especies: EspecieRepositoryPort,
    private readonly razas: RazaRepositoryPort,
    private readonly esquemas: EsquemaVacunacionRepositoryPort,
    private readonly dosis: EsquemaDosisRepositoryPort,
    private readonly vacunas: VacunaAplicadaRepositoryPort,
    private readonly reloj: RelojPort,
  ) {}

  async consultar(actor: UsuarioAutenticado, mascotaId: string): Promise<CarnetVista> {
    if (!actor.clinicaId) throw new ProhibidoError();
    const clinicaId = actor.clinicaId;
    const zona = actor.zonaHoraria;

    const mascota = await this.mascotas.buscar(clinicaId, mascotaId);
    if (!mascota) throw new MascotaNoEncontradaError();
    const [tutor, especie, raza, cabecera, aplicadas] = await Promise.all([
      this.tutores.buscar(clinicaId, mascota.tutorId),
      this.especies.buscar(clinicaId, mascota.especieId),
      mascota.razaId ? this.razas.buscar(clinicaId, mascota.razaId) : Promise.resolve(null),
      this.esquemas.buscarPorEspecie(clinicaId, mascota.especieId),
      this.vacunas.listarPorMascota(clinicaId, mascotaId),
    ]);
    if (!tutor) throw new MascotaNoEncontradaError();
    const dosisActivas = cabecera
      ? (await this.dosis.listar(clinicaId, cabecera.id)).filter((d) => d.activa)
      : [];

    const hoy = fechaLocal(this.reloj.ahora(), zona);
    const carnet = Carnet.componer(
      aplicadas.map((v) => ({
        id: v.id,
        aplicadaEn: v.aplicadaEn,
        nombreVacuna: v.nombreVacuna,
        dosisCodigo: v.dosisCodigo,
        dosisNombre: v.dosisNombre,
        codigoLote: v.codigoLote,
        veterinarioNombre: v.veterinarioNombre,
        proximaDosisFecha: v.proximaDosisFecha,
      })),
      dosisActivas,
      mascota.fechaNacimiento,
      hoy,
      zona,
    );

    return {
      mascota: {
        mascotaId: mascota.id,
        nombre: mascota.nombre,
        numeroHistoria: mascota.numeroHistoria,
        especie: especie?.nombre ?? '',
        raza: raza?.nombre ?? null,
        sexo: mascota.sexo,
        fechaNacimiento: mascota.fechaNacimiento,
        fechaNacimientoEstimada: mascota.fechaNacimientoEstimada,
        estado: mascota.estado,
      },
      tutor: {
        tutorId: tutor.id,
        nombre: [tutor.nombres, tutor.apellidos].filter(Boolean).join(' '),
        telefono: tutor.telefono,
      },
      aplicadas: carnet.aplicadas.map((v) => ({
        aplicacionId: v.id,
        fecha: fechaConOffset(v.aplicadaEn, zona),
        vacuna: v.nombreVacuna,
        dosisCodigo: v.dosisCodigo,
        dosisNombre: v.dosisNombre,
        codigoLote: v.codigoLote,
        veterinario: v.veterinarioNombre,
        proximaDosisFecha: v.proximaDosisFecha,
      })),
      pendientes: carnet.pendientes.map((p) => ({ ...p })),
      alDia: carnet.alDia,
    };
  }
}
