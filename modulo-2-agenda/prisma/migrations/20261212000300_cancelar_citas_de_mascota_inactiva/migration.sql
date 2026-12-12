-- Feature M2-011
CREATE TABLE mascota_inactivada (
  clinica_id uuid NOT NULL,
  mascota_id uuid NOT NULL,
  motivo text NOT NULL CHECK (motivo IN ('FALLECIMIENTO')),
  fecha date NOT NULL,
  registrada_en timestamptz NOT NULL,
  evento_id uuid NOT NULL,
  procesado_en timestamptz NOT NULL,
  PRIMARY KEY (clinica_id, mascota_id, motivo)
);

CREATE INDEX idx_cita_mascota_pendiente
  ON cita (clinica_id, mascota_id)
  WHERE estado IN ('PROGRAMADA', 'EN_SALA');
