// Feature M1-012
// Los textos de consentimiento por tipo (T017). Son fijos en esta versión: la clínica no los configura
// y el veterinario puede completarlos antes de la firma; lo que se firma queda copiado tal cual. Por
// revisar con la clínica antes de usarlos (docs/verificacion-coherencia.md).
import type { TipoDeConsentimiento } from '../../api/atenciones';

export const ETIQUETA_DE_CONSENTIMIENTO: Record<TipoDeConsentimiento, string> = {
  CIRUGIA: 'Cirugía',
  ANESTESIA: 'Anestesia',
  EUTANASIA: 'Eutanasia',
  OTRO: 'Otro procedimiento',
};

export const PLANTILLA_DE_CONSENTIMIENTO: Record<TipoDeConsentimiento, string> = {
  CIRUGIA:
    'Autorizo la cirugía de mi mascota. El médico veterinario me explicó el procedimiento, sus riesgos y las alternativas, y resolvió mis dudas. Entiendo que toda cirugía implica riesgos, incluida la anestesia, y que no se puede garantizar el resultado.',
  ANESTESIA:
    'Autorizo la anestesia de mi mascota. El médico veterinario me explicó sus riesgos y las precauciones previas (como el ayuno) y resolvió mis dudas. Entiendo que, aun con los cuidados necesarios, la anestesia puede tener complicaciones.',
  EUTANASIA:
    'Solicito y autorizo la eutanasia de mi mascota. El médico veterinario me explicó el procedimiento y que es irreversible. Declaro que soy el tutor o la persona autorizada por él para tomar esta decisión.',
  OTRO: 'Autorizo el procedimiento indicado por el médico veterinario. Me explicó en qué consiste, sus riesgos y las alternativas, y resolvió mis dudas.',
};
