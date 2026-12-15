// Feature M3-003
import { validarAnio, type DatosFestivo } from './festivo';

// UTC solo sirve para sumar días civiles sin cambios de hora.
function fechaCivil(anio: number, mes: number, dia: number) {
  return new Date(Date.UTC(anio, mes - 1, dia));
}
function ymd(dia: Date) {
  return dia.toISOString().slice(0, 10);
}

export class CalculadoraFestivosColombia {
  // Algoritmo gregoriano anónimo (Meeus/Jones/Butcher).
  static pascua(anio: number): string {
    validarAnio(anio);
    const a = anio % 19;
    const b = Math.floor(anio / 100);
    const c = anio % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const n = h + l - 7 * m + 114;
    return ymd(fechaCivil(anio, Math.floor(n / 31), (n % 31) + 1));
  }

  static calcular(anio: number): DatosFestivo[] {
    const pascua = CalculadoraFestivosColombia.pascua(anio);
    const fijo = (mes: number, dia: number) => ymd(fechaCivil(anio, mes, dia));
    function lunes(mes: number, dia: number) {
      const fecha = fechaCivil(anio, mes, dia);
      const traslado = (8 - fecha.getUTCDay()) % 7;
      fecha.setUTCDate(dia + traslado);
      return ymd(fecha);
    }
    function desdePascua(dias: number) {
      const fecha = new Date(pascua + 'T00:00:00Z');
      fecha.setUTCDate(fecha.getUTCDate() + dias);
      return ymd(fecha);
    }
    // Si coinciden dos celebraciones, se intenta insertar primero la primera de esta lista.
    return [
      { fecha: fijo(1, 1), nombre: 'Año Nuevo' },
      { fecha: lunes(1, 6), nombre: 'Reyes Magos' },
      { fecha: lunes(3, 19), nombre: 'San José' },
      { fecha: desdePascua(-3), nombre: 'Jueves Santo' },
      { fecha: desdePascua(-2), nombre: 'Viernes Santo' },
      { fecha: fijo(5, 1), nombre: 'Día del Trabajo' },
      { fecha: desdePascua(43), nombre: 'Ascensión del Señor' },
      { fecha: desdePascua(64), nombre: 'Corpus Christi' },
      { fecha: desdePascua(71), nombre: 'Sagrado Corazón' },
      { fecha: lunes(6, 29), nombre: 'San Pedro y San Pablo' },
      { fecha: fijo(7, 20), nombre: 'Día de la Independencia' },
      { fecha: fijo(8, 7), nombre: 'Batalla de Boyacá' },
      { fecha: lunes(8, 15), nombre: 'Asunción de la Virgen' },
      { fecha: lunes(10, 12), nombre: 'Día de la Raza' },
      { fecha: lunes(11, 1), nombre: 'Todos los Santos' },
      { fecha: lunes(11, 11), nombre: 'Independencia de Cartagena' },
      { fecha: fijo(12, 8), nombre: 'Inmaculada Concepción' },
      { fecha: fijo(12, 25), nombre: 'Navidad' },
    ].sort((a, b) => a.fecha.localeCompare(b.fecha));
  }
}
