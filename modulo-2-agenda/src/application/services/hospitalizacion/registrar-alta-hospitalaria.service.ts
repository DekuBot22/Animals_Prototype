// Feature M2-015
import {
  NoAutenticadoError,
  SedeNoPermitidaError,
  VersionEnConflictoError,
} from '../../../domain/errors/error-dominio';
import { HospitalizacionNoEncontradaError } from '../../../domain/errors/hospitalizacion-no-encontrada.error';
import {
  exigirEstanciaActiva,
  identificarEstancia,
  validarAlta,
} from '../../../domain/model/hospitalizacion/alta';
import { sobreDeAltaRegistrada } from '../../../domain/model/hospitalizacion/alta-registrada';
import {
  CalculadoraNoches,
  type NocheCobrable,
} from '../../../domain/model/hospitalizacion/noche-cobrable';
import { exigirAvanceDelTramo } from '../../../domain/model/hospitalizacion/traslado';
import { aDecimal } from '../../../domain/model/shared/decimal-texto';
import type {
  NocheVisible,
  RegistrarAltaHospitalariaUseCase,
} from '../../../domain/ports/in/hospitalizacion/registrar-alta-hospitalaria.use-case';
import type { ContextoPeticionPort } from '../../../domain/ports/out/contexto-peticion.port';
import type { AltaRepositoryPort } from '../../../domain/ports/out/hospitalizacion/alta.repository.port';
import type { ConsultaHospitalizacionRepositoryPort } from '../../../domain/ports/out/hospitalizacion/consulta-hospitalizacion.repository.port';
import type { TrasladoRepositoryPort } from '../../../domain/ports/out/hospitalizacion/traslado.repository.port';
import type { OutboxPort } from '../../../domain/ports/out/outbox.port';
import type { TransaccionPort } from '../../../domain/ports/out/transaccion.port';

export class RegistrarAltaHospitalariaService implements RegistrarAltaHospitalariaUseCase {
  private readonly calculadora = new CalculadoraNoches();

  constructor(
    private readonly contexto: ContextoPeticionPort,
    private readonly altas: AltaRepositoryPort,
    private readonly traslados: Pick<
      TrasladoRepositoryPort,
      'buscarEstancia' | 'bloquear' | 'cerrarTramo'
    >,
    private readonly consultas: Pick<ConsultaHospitalizacionRepositoryPort, 'detalle'>,
    private readonly outbox: Pick<OutboxPort, 'agregar'>,
    private readonly transaccion: TransaccionPort,
    private readonly ahora: () => Date,
  ) {}

  async registrar(id: string, solicitud: Record<string, unknown>) {
    const { motivoAlta, indicacionesAlta, version } = validarAlta(solicitud);
    const hospitalizacionId = identificarEstancia(id);
    const { sedeActiva: sedeId, usuarioId, zonaHoraria, correlacionId } = this.contexto.obtener();
    if (!sedeId) throw new SedeNoPermitidaError();
    if (!usuarioId) throw new NoAutenticadoError();
    const clinicaId = this.contexto.clinicaId();
    const estancia = { clinicaId, sedeId, hospitalizacionId };
    exigirVersionActiva(await this.traslados.buscarEstancia(estancia), version);

    return this.transaccion.ejecutar(async (tx) => {
      exigirVersionActiva(await this.traslados.bloquear(estancia, tx), version);
      const liquidacion = await this.altas.leerLiquidacion(estancia, tx);
      const abierto = liquidacion.tramos.find(({ hasta }) => hasta === null);
      if (!abierto) throw new VersionEnConflictoError();
      const altaEn = this.ahora();
      exigirAvanceDelTramo(abierto.desde, altaEn);
      await this.traslados.cerrarTramo(clinicaId, abierto.tramoId, altaEn, tx);
      await this.altas.cerrar(estancia, { altaEn, motivoAlta, indicacionesAlta, usuarioId }, tx);

      const noches = this.calculadora.calcular(
        liquidacion.tramos,
        liquidacion.ingresoEn,
        altaEn,
        zonaHoraria,
      );
      const sobre = sobreDeAltaRegistrada(
        { clinicaId, zonaHoraria, correlacionId },
        {
          hospitalizacionId,
          sedeId,
          motivoAlta,
          mascota: { mascotaId: liquidacion.mascotaId, nombre: liquidacion.mascotaNombre },
          tutor: {
            tutorId: liquidacion.tutorId,
            nombre: liquidacion.tutorNombre,
            tipoDocumento: liquidacion.tutorTipoDocumento,
            numeroDocumento: liquidacion.tutorNumeroDocumento,
          },
          noches,
        },
        liquidacion.ingresoEn,
        altaEn,
      );
      await this.outbox.agregar(sobre, tx);
      return { altaEn: sobre.datos.altaEn, noches: noches.map(nocheVisible) };
    });
  }

  async previa(id: string) {
    const hospitalizacionId = identificarEstancia(id);
    const { sedes, zonaHoraria } = this.contexto.obtener();
    const estancia = await this.consultas.detalle(this.contexto.clinicaId(), hospitalizacionId);
    if (!estancia || !sedes.some((sede) => sede.toLowerCase() === estancia.sedeId)) {
      throw new HospitalizacionNoEncontradaError();
    }
    exigirEstanciaActiva(estancia.estado);
    const noches = this.calculadora.calcular(
      estancia.tramos,
      estancia.ingresoEn,
      this.ahora(),
      zonaHoraria,
    );
    const totalBase = noches.reduce((total, noche) => total.plus(noche.tarifaNoche), aDecimal('0'));
    return { noches: noches.map(nocheVisible), totalBase: totalBase.toFixed(2) };
  }
}

function exigirVersionActiva(
  estancia: { estado: 'ACTIVA' | 'CERRADA'; version: number } | null,
  version: number,
): void {
  if (!estancia) throw new HospitalizacionNoEncontradaError();
  exigirEstanciaActiva(estancia.estado);
  if (estancia.version !== version) throw new VersionEnConflictoError();
}

function nocheVisible({ fecha, jaulaCodigo, area, tarifaNoche }: NocheCobrable): NocheVisible {
  return { fecha, jaulaCodigo, area, tarifaNoche };
}
