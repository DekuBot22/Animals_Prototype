// Feature M0-001
export interface RelojPort {
  ahora(): Date;
}

export const RELOJ_PORT = Symbol('RELOJ_PORT');
