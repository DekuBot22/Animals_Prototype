// Feature M2-005
import { ErrorDominio } from './error-dominio';

export class ServicioNoAgendableError extends ErrorDominio {
  constructor() {
    super('SERVICIO_NO_AGENDABLE', 409, 'El servicio no se puede agendar.');
  }
}

export class FueraDeHorarioError extends ErrorDominio {
  constructor() {
    super(
      'FUERA_DE_HORARIO',
      409,
      'El espacio está fuera del horario del veterinario o dentro de un bloqueo.',
    );
  }
}

export class HorarioOcupadoError extends ErrorDominio {
  constructor() {
    super('HORARIO_OCUPADO', 409, 'El veterinario ya tiene una cita que se cruza con ese espacio.');
  }
}

export class MascotaConCitaEnEseHorarioError extends ErrorDominio {
  constructor() {
    super(
      'MASCOTA_CON_CITA_EN_ESE_HORARIO',
      409,
      'La mascota ya tiene una cita que se cruza con ese espacio.',
    );
  }
}

export class CitaEnElPasadoError extends ErrorDominio {
  constructor() {
    super('CITA_EN_EL_PASADO', 400, 'No se agenda en una hora que ya pasó.');
  }
}
