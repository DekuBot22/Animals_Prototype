// Feature M2-001
export interface DatosClinica {
  nombreComercial: string;
  zonaHoraria: string;
}

export interface DatosSede {
  sedeId: string;
  nombre: string;
  direccion: string | null;
  telefono: string | null;
  activa: boolean;
}

export interface DatosClinicaSede {
  clinica: DatosClinica;
  sedes: DatosSede[];
}
