// Feature M2-001
import { ErrorDominio } from './error-dominio';
import type { ResumenCita } from '../model/horarios/cita-en-agenda';

export class VeterinarioNoEncontradoError extends ErrorDominio {
  constructor() {
    super(
      'VETERINARIO_NO_ENCONTRADO',
      404,
      'El usuario no es un veterinario activo de la clínica o no tiene agenda en la sede.',
    );
  }
}

export class SedeNoEncontradaError extends ErrorDominio {
  constructor() {
    super('SEDE_NO_ENCONTRADA', 404, 'La sede no existe en la clínica o está inactiva.');
  }
}

export class FranjaInvalidaError extends ErrorDominio {
  constructor() {
    super(
      'FRANJA_INVALIDA',
      400,
      'La franja debe tener inicio menor que fin, en múltiplos de 15 minutos y sin cruzar la medianoche.',
    );
  }
}

export class FranjaSuperpuestaError extends ErrorDominio {
  constructor() {
    super(
      'FRANJA_SUPERPUESTA',
      409,
      'El veterinario ya tiene una franja que se cruza con esa (en esta u otra sede).',
    );
  }
}

export class BloqueoInvalidoError extends ErrorDominio {
  constructor() {
    super('BLOQUEO_INVALIDO', 400, 'El bloqueo debe terminar después de empezar.');
  }
}

export class BloqueoNoEncontradoError extends ErrorDominio {
  constructor() {
    super('BLOQUEO_NO_ENCONTRADO', 404, 'El bloqueo no existe.');
  }
}

export class CitasEnBloqueoError extends ErrorDominio {
  constructor(citas: ResumenCita[]) {
    super(
      'CITAS_EN_BLOQUEO',
      409,
      'Hay citas activas en ese rango; reprográmelas antes de bloquear.',
      undefined,
      { citas },
    );
  }
}
