// Feature M1-001
// Puerto de entrada: el administrador mantiene especies, razas y el esquema de vacunación de cada
// especie; recepción y veterinaria consultan lo activo. La clínica sale siempre del token.
import type { UsuarioAutenticado } from '../../../model/shared/claims-token';

export interface RazaVista {
  razaId: string;
  nombre: string;
  activa: boolean;
  version: number;
}

export interface EspecieVista {
  especieId: string;
  codigo: string;
  nombre: string;
  activa: boolean;
  version: number;
  razas: RazaVista[];
}

export interface ListaEspeciesVista {
  items: EspecieVista[];
}

export interface DosisVista {
  dosisCodigo: string;
  nombre: string;
  orden: number;
  edadMinimaSemanas: number;
  intervaloDias: number | null;
  activa: boolean;
}

export interface EsquemaVista {
  especieId: string;
  /** Nulo mientras la especie no tiene esquema guardado (versión 0 y sin dosis). */
  nombre: string | null;
  version: number;
  /** ISO 8601 con el offset de la zona de la clínica; nulo si no hay esquema guardado. */
  actualizadoEn: string | null;
  dosis: DosisVista[];
}

export interface CrearEspecieComando {
  codigo: string;
  nombre: string;
}

export interface ActualizarEspecieComando {
  nombre: string;
  activa: boolean;
  version: number;
}

export interface CrearRazaComando {
  nombre: string;
}

export interface ActualizarRazaComando {
  nombre: string;
  activa: boolean;
  version: number;
}

export interface DosisComando {
  dosisCodigo: string;
  nombre: string;
  orden: number;
  edadMinimaSemanas: number;
  intervaloDias?: number | null;
}

export interface ReemplazarEsquemaComando {
  nombre: string;
  dosis: DosisComando[];
  /** Obligatoria si el esquema ya existe; sin esquema guardado se omite (o va en 0). */
  version?: number;
}

export interface ConfigurarEspeciesYEsquemasDeVacunasUseCase {
  /** Solo `ADMIN_CLINICA` puede pedir las inactivas. */
  listarEspecies(
    actor: UsuarioAutenticado,
    filtro: { incluirInactivas: boolean },
  ): Promise<ListaEspeciesVista>;
  crearEspecie(actor: UsuarioAutenticado, comando: CrearEspecieComando): Promise<EspecieVista>;
  actualizarEspecie(
    actor: UsuarioAutenticado,
    especieId: string,
    comando: ActualizarEspecieComando,
  ): Promise<EspecieVista>;
  crearRaza(
    actor: UsuarioAutenticado,
    especieId: string,
    comando: CrearRazaComando,
  ): Promise<RazaVista>;
  actualizarRaza(
    actor: UsuarioAutenticado,
    razaId: string,
    comando: ActualizarRazaComando,
  ): Promise<RazaVista>;
  obtenerEsquema(actor: UsuarioAutenticado, especieId: string): Promise<EsquemaVista>;
  reemplazarEsquema(
    actor: UsuarioAutenticado,
    especieId: string,
    comando: ReemplazarEsquemaComando,
  ): Promise<EsquemaVista>;
}

export const CONFIGURAR_ESPECIES_Y_ESQUEMAS_DE_VACUNAS_USE_CASE = Symbol(
  'CONFIGURAR_ESPECIES_Y_ESQUEMAS_DE_VACUNAS_USE_CASE',
);
