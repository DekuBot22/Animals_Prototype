// Feature M1-004
// Mascota de ejemplo para las pruebas: una `Mascota` ya guardada (activa, versión 1) con los datos
// de la spec (Luna, hembra, mediana, 12 kg).
import { Mascota, type DatosMascota } from '../../src/domain/model/registro/mascota';

export function unaMascota(cambios: Partial<DatosMascota> = {}): Mascota {
  return new Mascota({
    id: 'm-1',
    clinicaId: 'c-1',
    tutorId: 't-1',
    numeroHistoria: 'HC-000001',
    nombre: 'Luna',
    especieId: 'e-1',
    razaId: null,
    sexo: 'HEMBRA',
    fechaNacimiento: '2023-05-14',
    fechaNacimientoEstimada: false,
    color: null,
    microchip: '985112003456789',
    esterilizado: false,
    tamano: 'MEDIANO',
    pesoKg: '12.00',
    alergias: null,
    condicionesCronicas: null,
    alertaComportamiento: null,
    estado: 'ACTIVA',
    version: 1,
    actualizadoEn: new Date('2026-12-03T15:00:00Z'),
    ...cambios,
  });
}
