-- Feature M2-001
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE veterinario_agenda (
  clinica_id uuid NOT NULL,
  veterinario_id uuid NOT NULL,
  nombre text NOT NULL,
  sedes uuid[] NOT NULL,
  activo_en_m0 boolean NOT NULL,
  sincronizado_en timestamptz NOT NULL,
  version integer NOT NULL DEFAULT 0 CHECK (version >= 0),
  PRIMARY KEY (clinica_id, veterinario_id)
);

CREATE TABLE horario_franja (
  clinica_id uuid NOT NULL,
  id uuid NOT NULL,
  veterinario_id uuid NOT NULL,
  sede_id uuid NOT NULL,
  dia_semana integer NOT NULL CHECK (dia_semana BETWEEN 1 AND 7),
  hora_inicio time NOT NULL,
  hora_fin time NOT NULL,
  PRIMARY KEY (clinica_id, id),
  FOREIGN KEY (clinica_id, veterinario_id)
    REFERENCES veterinario_agenda (clinica_id, veterinario_id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT horario_franja_intervalo_valido CHECK (
    hora_inicio < hora_fin
    AND mod(extract(epoch FROM hora_inicio), 900) = 0
    AND mod(extract(epoch FROM hora_fin), 900) = 0
  ),
  CONSTRAINT horario_franja_sin_cruces EXCLUDE USING gist (
    clinica_id WITH =,
    veterinario_id WITH =,
    dia_semana WITH =,
    int4range(extract(epoch FROM hora_inicio)::int, extract(epoch FROM hora_fin)::int, '[)') WITH &&
  )
);
CREATE INDEX idx_horario_franja_veterinario ON horario_franja (clinica_id, veterinario_id);
CREATE INDEX idx_horario_franja_sede ON horario_franja (clinica_id, sede_id);

CREATE TABLE bloqueo_agenda (
  clinica_id uuid NOT NULL,
  id uuid NOT NULL,
  veterinario_id uuid NOT NULL,
  inicio timestamptz NOT NULL,
  fin timestamptz NOT NULL,
  motivo text NOT NULL CHECK (motivo IN ('VACACIONES', 'PERMISO', 'CAPACITACION', 'OTRO')),
  observacion text,
  creado_por uuid NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (clinica_id, id),
  FOREIGN KEY (clinica_id, veterinario_id)
    REFERENCES veterinario_agenda (clinica_id, veterinario_id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT bloqueo_agenda_intervalo_valido CHECK (inicio < fin)
);
CREATE INDEX idx_bloqueo_agenda_rango ON bloqueo_agenda (clinica_id, veterinario_id, inicio, fin);

CREATE TABLE datos_clinica (
  clinica_id uuid PRIMARY KEY,
  nombre_comercial text NOT NULL,
  zona_horaria text NOT NULL,
  sincronizado_en timestamptz NOT NULL
);

CREATE TABLE datos_sede (
  clinica_id uuid NOT NULL,
  sede_id uuid NOT NULL,
  nombre text NOT NULL,
  direccion text,
  telefono text,
  activa boolean NOT NULL,
  sincronizado_en timestamptz NOT NULL,
  PRIMARY KEY (clinica_id, sede_id)
);
