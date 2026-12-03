// Feature M1-009
/** La hora actual: un puerto para que los casos de uso no dependan del reloj del servidor y las pruebas usen una hora fija. */
export interface RelojPort {
  ahora(): Date;
}

export const RELOJ_PORT = Symbol('RELOJ_PORT');
