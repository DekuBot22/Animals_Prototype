// Feature M0-001
// Código de un solo uso (60 s) que M0 entrega a la app de otro módulo para canjearlo por su sesión.
// Solo existe su SHA-256; el código en claro viaja una vez en la URL de retorno.
export const SEGUNDOS_DE_VIDA_CODIGO = 60;

export interface DatosCodigoAutorizacion {
  codigoHash: string;
  usuarioId: string;
  clinicaId: string | null;
  volverA: string;
  expiraEn: Date;
  usadoEn: Date | null;
}

export class CodigoAutorizacion {
  constructor(readonly datos: DatosCodigoAutorizacion) {}

  static crear(
    codigoHash: string,
    usuarioId: string,
    clinicaId: string | null,
    volverA: string,
    ahora: Date,
  ): CodigoAutorizacion {
    return new CodigoAutorizacion({
      codigoHash,
      usuarioId,
      clinicaId,
      volverA,
      expiraEn: new Date(ahora.getTime() + SEGUNDOS_DE_VIDA_CODIGO * 1000),
      usadoEn: null,
    });
  }

  get codigoHash(): string {
    return this.datos.codigoHash;
  }
  get usuarioId(): string {
    return this.datos.usuarioId;
  }
  get clinicaId(): string | null {
    return this.datos.clinicaId;
  }

  estaVigente(ahora: Date): boolean {
    return this.datos.usadoEn === null && this.datos.expiraEn.getTime() > ahora.getTime();
  }
}
