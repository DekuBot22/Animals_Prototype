// Feature M2-013
import { DatosInvalidosError, SedeNoPermitidaError } from '../../../domain/errors/error-dominio';
import { HospitalizacionNoEncontradaError } from '../../../domain/errors/hospitalizacion-no-encontrada.error';
import { esFechaYmd, fechaConOffset, inicioDelDiaLocal } from '../../../domain/model/shared/fechas';
import {
  inicioDelDiaLocalSiguiente,
  mascotaDe,
  nochesTranscurridas,
  proyectarOcupacion,
  Tablero,
} from '../../../domain/model/hospitalizacion/tablero';
import { normalizarPaginacion } from '../../../domain/model/shared/paginacion';
import { PATRON_UUID } from '../../../domain/model/shared/sobre-evento';
import type {
  ConsultaHistorial,
  ConsultarTableroDeHospitalizacionUseCase,
} from '../../../domain/ports/in/hospitalizacion/consultar-tablero-de-hospitalizacion.use-case';
import type { ContextoPeticionPort } from '../../../domain/ports/out/contexto-peticion.port';
import type { ConsultaHospitalizacionRepositoryPort } from '../../../domain/ports/out/hospitalizacion/consulta-hospitalizacion.repository.port';

export class ConsultarTableroDeHospitalizacionService
  implements ConsultarTableroDeHospitalizacionUseCase
{
  constructor(
    private readonly contexto: ContextoPeticionPort,
    private readonly consultas: ConsultaHospitalizacionRepositoryPort,
    private readonly ahora: () => Date,
    private readonly pacientesFrontUrl: string,
  ) {}

  async tablero() {
    const clinicaId = this.contexto.clinicaId();
    const { sedeActiva, zonaHoraria } = this.contexto.obtener();
    if (!sedeActiva) throw new SedeNoPermitidaError();
    const jaulas = await this.consultas.tablero(clinicaId, sedeActiva);
    const urlAtenciones = this.pacientesFrontUrl.replace(/\/+$/, '') + '/atenciones?';
    return new Tablero(jaulas).proyectar(
      this.ahora(),
      zonaHoraria,
      ({ mascotaId, hospitalizacionId }) =>
        urlAtenciones + new URLSearchParams({ mascotaId, hospitalizacionId }),
    );
  }

  async detalle(hospitalizacionId: string) {
    if (!PATRON_UUID.test(hospitalizacionId)) {
      throw new DatosInvalidosError([
        { campo: 'hospitalizacionId', problema: 'Indique un identificador válido.' },
      ]);
    }
    const { sedes, zonaHoraria } = this.contexto.obtener();
    const estancia = await this.consultas.detalle(
      this.contexto.clinicaId(),
      hospitalizacionId.toLowerCase(),
    );
    if (!estancia || !sedes.some((sede) => sede.toLowerCase() === estancia.sedeId))
      throw new HospitalizacionNoEncontradaError();
    const {
      sedeId,
      estado,
      altaEn,
      motivoAlta,
      indicacionesAlta,
      version,
      motivo,
      diagnosticoIngreso,
      atencionOrigenId,
      tutorId,
      tutorNombre,
      tutorTipoDocumento,
      tutorNumeroDocumento,
      tramos,
    } = estancia;
    return {
      ...proyectarOcupacion(estancia, altaEn ?? this.ahora(), zonaHoraria),
      sedeId,
      estado,
      motivoAlta,
      indicacionesAlta,
      version,
      motivo,
      diagnosticoIngreso,
      atencionOrigenId,
      altaEn: altaEn && fechaConOffset(altaEn, zonaHoraria),
      tutor: {
        tutorId,
        nombre: tutorNombre,
        tipoDocumento: tutorTipoDocumento,
        numeroDocumento: tutorNumeroDocumento,
      },
      tramos: tramos.map(({ desde, hasta, ...tramo }) => ({
        ...tramo,
        desde: fechaConOffset(desde, zonaHoraria),
        hasta: hasta && fechaConOffset(hasta, zonaHoraria),
      })),
    };
  }

  async historial(consulta: ConsultaHistorial) {
    const clinicaId = this.contexto.clinicaId();
    const { sedeActiva, sedes, zonaHoraria } = this.contexto.obtener();
    const { desde, hasta, estado } = consulta;
    for (const [campo, fecha] of Object.entries({ desde, hasta })) {
      if (fecha !== undefined && !esFechaYmd(fecha)) {
        throw new DatosInvalidosError([
          { campo, problema: 'Indique una fecha válida en formato AAAA-MM-DD.' },
        ]);
      }
    }
    if (desde && hasta && desde > hasta) {
      throw new DatosInvalidosError([
        { campo: 'hasta', problema: 'La fecha final debe ser igual o posterior a la inicial.' },
      ]);
    }
    const pagina = await this.consultas.historial(clinicaId, {
      ...normalizarPaginacion(consulta),
      sedes: sedeActiva ? [sedeActiva] : sedes,
      estado,
      inicio: desde ? inicioDelDiaLocal(desde, zonaHoraria) : undefined,
      finExclusivo: hasta ? inicioDelDiaLocalSiguiente(hasta, zonaHoraria) : undefined,
    });
    const ahora = this.ahora();
    return {
      ...pagina,
      items: pagina.items.map(({ ingresoEn, altaEn, ...fila }) => ({
        hospitalizacionId: fila.hospitalizacionId,
        sedeId: fila.sedeId,
        mascota: mascotaDe(fila),
        estado: fila.estado,
        motivoAlta: fila.motivoAlta,
        jaula: fila.jaula,
        ingresoEn: fechaConOffset(ingresoEn, zonaHoraria),
        altaEn: altaEn && fechaConOffset(altaEn, zonaHoraria),
        noches: nochesTranscurridas(ingresoEn, altaEn ?? ahora, zonaHoraria),
      })),
    };
  }
}
