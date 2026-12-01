// Feature M1-004
// Historial de tutor: una fila por cada cambio de responsable de una mascota (FR-006). Solo se
// agrega: nada se edita ni se borra, así las atenciones pasadas conservan el tutor de su momento.
export interface DatosHistorialTutor {
  id: string;
  clinicaId: string;
  mascotaId: string;
  tutorAnteriorId: string;
  tutorNuevoId: string;
  cambiadoPor: string;
  cambiadoEn: Date;
}

export class HistorialTutor {
  readonly id: string;
  readonly clinicaId: string;
  readonly mascotaId: string;
  readonly tutorAnteriorId: string;
  readonly tutorNuevoId: string;
  readonly cambiadoPor: string;
  readonly cambiadoEn: Date;

  constructor(datos: DatosHistorialTutor) {
    this.id = datos.id;
    this.clinicaId = datos.clinicaId;
    this.mascotaId = datos.mascotaId;
    this.tutorAnteriorId = datos.tutorAnteriorId;
    this.tutorNuevoId = datos.tutorNuevoId;
    this.cambiadoPor = datos.cambiadoPor;
    this.cambiadoEn = datos.cambiadoEn;
  }

  static registrar(datos: DatosHistorialTutor): HistorialTutor {
    return new HistorialTutor(datos);
  }
}
