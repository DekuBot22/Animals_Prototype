// Feature M3-011
// Feature M3-008
import { CajaNoAbiertaError } from '../../../domain/errors/caja-no-abierta.error';
import { CajaYaAbiertaError } from '../../../domain/errors/caja-ya-abierta.error';
import {
  DatosInvalidosError,
  NoAutenticadoError,
  SedeNoPermitidaError,
} from '../../../domain/errors/error-dominio';
import { SesionCajaNoEncontradaError } from '../../../domain/errors/sesion-caja-no-encontrada.error';
import {
  calcularArqueo,
  efectivoEsperado,
  importeCaja,
  validarCierre,
} from '../../../domain/model/caja/sesion-caja';
import { fechaConOffset, fechaLocal } from '../../../domain/model/shared/fechas';
import { limiteFecha } from '../../../domain/model/shared/limite-fecha';
import { crearPagina, normalizarPaginacion } from '../../../domain/model/shared/paginacion';
import { PATRON_UUID } from '../../../domain/model/shared/sobre-evento';
import type {
  AbrirYCerrarCajaUseCase,
  ConsultaArqueos,
  SolicitudCierre,
} from '../../../domain/ports/in/caja/abrir-y-cerrar-caja.use-case';
import type { PagosDeSesionPort } from '../../../domain/ports/out/caja/pagos-de-sesion.port';
import type {
  FiltroSesiones,
  SesionCajaRepositoryPort,
} from '../../../domain/ports/out/caja/sesion-caja.repository.port';
import type { ContextoPeticionPort } from '../../../domain/ports/out/contexto-peticion.port';
import type { RelojPort } from '../../../domain/ports/out/reloj.port';
import type { TransaccionPort } from '../../../domain/ports/out/transaccion.port';

function filtros(consulta: ConsultaArqueos, zona: string): FiltroSesiones {
  const f: FiltroSesiones = {};
  for (const campo of ['sedeId', 'cajeroId'] as const) {
    const id = consulta[campo];
    if (id === undefined) continue;
    if (!PATRON_UUID.test(id))
      throw new DatosInvalidosError([{ campo, problema: 'Indique un identificador válido.' }]);
    f[campo] = id.toLowerCase();
  }
  for (const campo of ['desde', 'hasta'] as const) {
    const fecha = consulta[campo];
    if (fecha === undefined) continue;
    const limite = limiteFecha(fecha, campo, zona);
    if (!limite)
      throw new DatosInvalidosError([
        { campo, problema: 'Indique una fecha válida en formato AAAA-MM-DD.' },
      ]);
    f[campo === 'desde' ? 'desde' : 'hastaExclusivo'] = limite;
  }
  return f;
}

export class AbrirYCerrarCajaService implements AbrirYCerrarCajaUseCase {
  constructor(
    private readonly contexto: ContextoPeticionPort,
    private readonly transaccion: TransaccionPort,
    private readonly reloj: RelojPort,
    private readonly sesiones: SesionCajaRepositoryPort,
    private readonly pagos: PagosDeSesionPort,
  ) {}

  private cajero() {
    const { usuarioId, nombre, sedeActiva, zonaHoraria } = this.contexto.obtener();
    if (!usuarioId) throw new NoAutenticadoError();
    return {
      clinicaId: this.contexto.clinicaId(),
      cajeroId: usuarioId.toLowerCase(),
      cajeroNombre: nombre ?? '',
      sedeActiva,
      zonaHoraria,
    };
  }

  async abrir(valor: string) {
    const { clinicaId, cajeroId, cajeroNombre, sedeActiva, zonaHoraria } = this.cajero();
    if (!sedeActiva) throw new SedeNoPermitidaError();
    const baseInicial = importeCaja(valor, 'baseInicial');
    const apertura = await this.sesiones.abrir({
      clinicaId,
      cajeroId,
      cajeroNombre,
      sedeId: sedeActiva,
      baseInicial,
    });
    if (!apertura) throw new CajaYaAbiertaError();
    return {
      sesionCajaId: apertura.sesionCajaId,
      abiertaEn: fechaConOffset(apertura.abiertaEn, zonaHoraria),
    };
  }

  async actual() {
    const { clinicaId, cajeroId, zonaHoraria } = this.cajero();
    const sesion = await this.sesiones.actual(clinicaId, cajeroId);
    if (!sesion) throw new CajaNoAbiertaError();
    const { sesionCajaId, sedeId, cajeroNombre, estado, abiertaEn, baseInicial, version } = sesion;
    const resumen = await this.pagos.resumen(clinicaId, sesionCajaId);
    return {
      sesionCajaId,
      sedeId,
      cajeroNombre,
      estado,
      abiertaEn: fechaConOffset(abiertaEn, zonaHoraria),
      baseInicial,
      version,
      ...resumen,
      efectivoEsperado: efectivoEsperado(baseInicial, resumen.totalesPorMedio),
      deDiasAnteriores:
        fechaLocal(abiertaEn, zonaHoraria) < fechaLocal(this.reloj.ahora(), zonaHoraria),
    };
  }

  async cerrar(id: string, entrada: SolicitudCierre) {
    const { clinicaId, cajeroId } = this.cajero();
    const contado = importeCaja(entrada.efectivoContado, 'efectivoContado');
    const { version } = entrada;
    if (!Number.isInteger(version) || version < 1)
      throw new DatosInvalidosError([
        { campo: 'version', problema: 'Debe ser un entero mayor o igual que 1.' },
      ]);
    if (
      entrada.observaciones !== undefined &&
      (typeof entrada.observaciones !== 'string' || [...entrada.observaciones.trim()].length > 500)
    ) {
      throw new DatosInvalidosError([
        { campo: 'observaciones', problema: 'Escriba un texto de hasta 500 caracteres.' },
      ]);
    }
    const observaciones = entrada.observaciones?.trim() || null;
    return this.transaccion.ejecutar(async (tx) => {
      if (!PATRON_UUID.test(id)) throw new SesionCajaNoEncontradaError();
      const sesion = await this.sesiones.bloquear(clinicaId, id.toLowerCase(), tx);
      if (!sesion) throw new SesionCajaNoEncontradaError();
      validarCierre(sesion, cajeroId, version);
      const { totalesPorMedio } = await this.pagos.resumen(clinicaId, sesion.sesionCajaId, tx);
      const arqueo = calcularArqueo(sesion.baseInicial, contado, totalesPorMedio);
      await this.sesiones.cerrar(clinicaId, sesion.sesionCajaId, arqueo, observaciones, tx);
      return arqueo;
    });
  }

  async listar(consulta: ConsultaArqueos) {
    const zona = this.contexto.obtener().zonaHoraria;
    const pagina = normalizarPaginacion(consulta);
    const { items, total } = await this.sesiones.listar(
      this.contexto.clinicaId(),
      filtros(consulta, zona),
      pagina,
    );
    return crearPagina(
      items.map(({ clinicaId: _clinica, abiertaEn, cerradaEn, ...datos }) => ({
        ...datos,
        abiertaEn: fechaConOffset(abiertaEn, zona),
        cerradaEn: cerradaEn ? fechaConOffset(cerradaEn, zona) : null,
      })),
      total,
      pagina,
    );
  }
}
