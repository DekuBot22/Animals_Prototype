// Feature M0-001
// Sesión de navegador del inicio de sesión único: 8 horas, revocable (cookie `vet_sso`).
export const HORAS_SESION_NAVEGADOR = 8;

export interface DatosSesionNavegador {
  id: string;
  usuarioId: string;
  clinicaId: string | null;
  creadaEn: Date;
  expiraEn: Date;
  revocadaEn: Date | null;
}

export class SesionNavegador {
  constructor(readonly datos: DatosSesionNavegador) {}

  static crear(
    id: string,
    usuarioId: string,
    clinicaId: string | null,
    ahora: Date,
  ): SesionNavegador {
    return new SesionNavegador({
      id,
      usuarioId,
      clinicaId,
      creadaEn: ahora,
      expiraEn: new Date(ahora.getTime() + HORAS_SESION_NAVEGADOR * 3_600_000),
      revocadaEn: null,
    });
  }

  get id(): string {
    return this.datos.id;
  }
  get usuarioId(): string {
    return this.datos.usuarioId;
  }
  get clinicaId(): string | null {
    return this.datos.clinicaId;
  }
  get expiraEn(): Date {
    return this.datos.expiraEn;
  }

  estaVigente(ahora: Date): boolean {
    return this.datos.revocadaEn === null && this.datos.expiraEn.getTime() > ahora.getTime();
  }
}
