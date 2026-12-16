-- Feature M3-012
CREATE TABLE pago (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinica_id uuid NOT NULL,
  sede_id uuid NOT NULL,
  factura_id uuid NOT NULL REFERENCES factura(id),
  sesion_caja_id uuid NOT NULL REFERENCES sesion_caja(id),
  tipo text NOT NULL CHECK (tipo IN ('PAGO','DEVOLUCION')),
  medio text NOT NULL CHECK (medio IN ('EFECTIVO','TARJETA_DEBITO','TARJETA_CREDITO','TRANSFERENCIA')),
  valor numeric(12,2) NOT NULL CHECK (valor > 0),
  referencia text,
  recibido numeric(12,2),
  cambio numeric(12,2),
  pago_original_id uuid REFERENCES pago(id),
  motivo text,
  registrado_por uuid NOT NULL,
  registrado_en timestamptz(6) NOT NULL DEFAULT now(),
  CONSTRAINT pago_referencia CHECK (
    tipo <> 'PAGO' OR medio = 'EFECTIVO' OR (referencia IS NOT NULL AND btrim(referencia) <> '')
  ),
  CONSTRAINT pago_efectivo CHECK (
    CASE WHEN tipo = 'PAGO' AND medio = 'EFECTIVO'
      THEN recibido IS NOT NULL AND cambio IS NOT NULL AND cambio >= 0 AND cambio = recibido - valor
      ELSE recibido IS NULL AND cambio IS NULL END
  ),
  CONSTRAINT pago_devolucion CHECK (
    (tipo = 'DEVOLUCION') = (pago_original_id IS NOT NULL)
    AND (tipo = 'DEVOLUCION') = (motivo IS NOT NULL)
  ),
  UNIQUE (clinica_id, pago_original_id)
);

CREATE INDEX idx_pago_factura ON pago (clinica_id, factura_id);
CREATE INDEX idx_pago_sesion ON pago (clinica_id, sesion_caja_id);
