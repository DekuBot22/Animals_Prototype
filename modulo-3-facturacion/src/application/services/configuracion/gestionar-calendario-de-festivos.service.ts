// Feature M3-003
import { FestivoDuplicadoError } from '../../../domain/errors/festivo-duplicado.error';
import { FestivoNoEncontradoError } from '../../../domain/errors/festivo-no-encontrado.error';
import { CalculadoraFestivosColombia } from '../../../domain/model/configuracion/calculadora-festivos-colombia';
import {
  validarAnio,
  validarFestivo,
  type DatosFestivo,
} from '../../../domain/model/configuracion/festivo';
import type { GestionarCalendarioDeFestivosUseCase } from '../../../domain/ports/in/configuracion/gestionar-calendario-de-festivos.use-case';
import type { FestivoRepositoryPort } from '../../../domain/ports/out/configuracion/festivo.repository.port';
import type { ContextoPeticionPort } from '../../../domain/ports/out/contexto-peticion.port';
import type { TransaccionPort } from '../../../domain/ports/out/transaccion.port';
import { cambioFiscal } from './contexto-fiscal';

export class GestionarCalendarioDeFestivosService implements GestionarCalendarioDeFestivosUseCase {
  constructor(
    private readonly contexto: ContextoPeticionPort,
    private readonly festivos: FestivoRepositoryPort,
    private readonly transaccion: TransaccionPort,
  ) {}
  async listar(anio: number) {
    validarAnio(anio);
    return { items: await this.festivos.listar(this.contexto.clinicaId(), anio) };
  }
  async cargarColombia(anio: number) {
    const cambio = cambioFiscal(this.contexto);
    const fechas = CalculadoraFestivosColombia.calcular(anio);
    const creados = await this.transaccion.ejecutar((tx) =>
      this.festivos.cargar(cambio, fechas, tx),
    );
    return { creados, existentes: fechas.length - creados };
  }
  async agregar(datos: DatosFestivo) {
    const cambio = cambioFiscal(this.contexto);
    const manual = validarFestivo(datos);
    const creado = await this.transaccion.ejecutar((tx) =>
      this.festivos.agregar(cambio, manual, tx),
    );
    if (!creado) throw new FestivoDuplicadoError();
    return creado;
  }
  async quitar(id: string) {
    if (!(await this.festivos.quitar(this.contexto.clinicaId(), id)))
      throw new FestivoNoEncontradoError();
  }
}
