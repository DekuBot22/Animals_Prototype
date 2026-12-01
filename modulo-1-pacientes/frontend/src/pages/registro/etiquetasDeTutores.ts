// Feature M1-003
import type { TipoDeDocumento } from '../../api/tutores';

export const ETIQUETA_DOCUMENTO: Record<TipoDeDocumento, string> = {
  CC: 'Cédula de ciudadanía',
  CE: 'Cédula de extranjería',
  NIT: 'NIT (empresa)',
  PASAPORTE: 'Pasaporte',
  PPT: 'Permiso por protección temporal',
};

/** Reglas del backend (FR-002) para avisar antes de enviar. */
export const REGLA_DOCUMENTO: Record<TipoDeDocumento, { patron: RegExp; ayuda: string }> = {
  CC: { patron: /^\d{5,10}$/, ayuda: 'De 5 a 10 dígitos, sin puntos.' },
  NIT: { patron: /^\d{9,10}$/, ayuda: '9 o 10 dígitos, sin guion ni dígito de verificación.' },
  CE: { patron: /^[A-Za-z0-9]{4,20}$/, ayuda: 'De 4 a 20 letras o dígitos.' },
  PASAPORTE: { patron: /^[A-Za-z0-9]{4,20}$/, ayuda: 'De 4 a 20 letras o dígitos.' },
  PPT: { patron: /^[A-Za-z0-9]{4,20}$/, ayuda: 'De 4 a 20 letras o dígitos.' },
};
