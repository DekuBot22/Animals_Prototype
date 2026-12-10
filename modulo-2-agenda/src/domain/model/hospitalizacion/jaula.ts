// Feature M2-002
import { DatosInvalidosError, VersionEnConflictoError } from '../../errors/error-dominio';
import { JaulaNoEncontradaError, JaulaOcupadaError } from '../../errors/jaulas.error';
import { TarifaNoche } from './tarifa-noche';

export const AREAS_JAULA = ['GENERAL', 'AISLAMIENTO', 'UCI'] as const;
export const TAMANOS_JAULA = ['PEQUENO', 'MEDIANO', 'GRANDE', 'GIGANTE'] as const;
export const CATEGORIAS_IMPUESTO = ['GENERAL', 'REDUCIDA', 'EXENTO', 'EXCLUIDO'] as const;
export const ESTADOS_JAULA = ['ACTIVA', 'FUERA_DE_SERVICIO', 'ARCHIVADA'] as const;

export type AreaJaula = (typeof AREAS_JAULA)[number];
export type TamanoJaula = (typeof TAMANOS_JAULA)[number];
export type CategoriaImpuesto = (typeof CATEGORIAS_IMPUESTO)[number];
export type EstadoJaula = (typeof ESTADOS_JAULA)[number];

export interface CamposJaula {
  codigo: string;
  area: AreaJaula;
  tamanoMaximo: TamanoJaula;
  categoriaImpuesto: CategoriaImpuesto;
  tarifaNoche: unknown;
}

export interface DatosJaula extends Omit<CamposJaula, 'tarifaNoche'> {
  tarifaNoche: string;
}

export interface JaulaRegistrada extends DatosJaula {
  jaulaId: string;
  clinicaId: string;
  sedeId: string;
  estado: EstadoJaula;
  version: number;
}

const CODIGO = /^[A-Z0-9-]{2,10}$/;

export class Jaula {
  constructor(readonly datos: Readonly<JaulaRegistrada>) {}

  static validarCampos(campos: CamposJaula): DatosJaula {
    if (!CODIGO.test(campos.codigo)) {
      throw new DatosInvalidosError([
        { campo: 'codigo', problema: 'Use de 2 a 10 letras mayúsculas, dígitos o guiones.' },
      ]);
    }
    const { codigo, area, tamanoMaximo, categoriaImpuesto, tarifaNoche } = campos;
    return {
      codigo,
      area,
      tamanoMaximo,
      categoriaImpuesto,
      tarifaNoche: TarifaNoche.desde(tarifaNoche).valor,
    };
  }

  admiteTamano(tamano: TamanoJaula | 'NO_APLICA'): boolean {
    return (
      tamano === 'NO_APLICA' ||
      TAMANOS_JAULA.indexOf(tamano) <= TAMANOS_JAULA.indexOf(this.datos.tamanoMaximo)
    );
  }

  verificarNoArchivada(): void {
    if (this.datos.estado === 'ARCHIVADA') throw new JaulaNoEncontradaError();
  }

  private verificarVigente(version: number): void {
    this.verificarNoArchivada();
    if (this.datos.version !== version) throw new VersionEnConflictoError();
  }

  editar(campos: CamposJaula, version: number, ocupada: boolean): Jaula {
    this.verificarVigente(version);
    const datos = Jaula.validarCampos(campos);
    if (
      ocupada &&
      (datos.area !== this.datos.area || datos.tamanoMaximo !== this.datos.tamanoMaximo)
    ) {
      throw new JaulaOcupadaError();
    }
    return new Jaula({ ...this.datos, ...datos, version: version + 1 });
  }

  cambiarEstado(estado: EstadoJaula, version: number, ocupada: boolean): Jaula {
    this.verificarVigente(version);
    if (estado === this.datos.estado) return this;
    if (ocupada && estado !== 'ACTIVA') throw new JaulaOcupadaError();
    return new Jaula({ ...this.datos, estado, version: version + 1 });
  }
}
