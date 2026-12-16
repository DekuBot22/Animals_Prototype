-- Feature M3-010
CREATE TABLE factura (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id uuid NOT NULL,
    sede_id uuid NOT NULL,
    numero text NOT NULL,
    resolucion_id uuid NOT NULL REFERENCES resolucion_numeracion (id),
    consecutivo bigint NOT NULL CHECK (consecutivo > 0),
    origen text NOT NULL CHECK (origen IN ('CUENTA', 'VENTA_MOSTRADOR')),
    tipo_adquiriente text NOT NULL CHECK (tipo_adquiriente IN ('TUTOR', 'CONSUMIDOR_FINAL', 'OTRO')),
    tutor_id uuid,
    adquiriente_nombre text NOT NULL,
    adquiriente_tipo_documento text NOT NULL,
    adquiriente_numero_documento text NOT NULL,
    adquiriente_email text,
    adquiriente_direccion text,
    adquiriente_ciudad text,
    emisor_razon_social text NOT NULL,
    emisor_nit text NOT NULL,
    emisor_digito_verificacion text NOT NULL,
    emisor_direccion text NOT NULL,
    emisor_ciudad text NOT NULL,
    emisor_telefono text NOT NULL,
    emisor_email text NOT NULL,
    emitida_en timestamptz(6) NOT NULL DEFAULT now(),
    emitida_por uuid NOT NULL,
    subtotal numeric(12,2) NOT NULL CHECK (subtotal >= 0),
    total_recargos numeric(12,2) NOT NULL CHECK (total_recargos >= 0),
    total_impuestos numeric(12,2) NOT NULL CHECK (total_impuestos >= 0),
    total numeric(12,2) NOT NULL CHECK (total >= 0),
    estado text NOT NULL DEFAULT 'EMITIDA' CHECK (estado IN ('EMITIDA', 'ANULADA')),
    estado_pago text NOT NULL DEFAULT 'PENDIENTE' CHECK (estado_pago IN ('PENDIENTE', 'PARCIAL', 'PAGADA')),
    saldo numeric(12,2) NOT NULL,
    cufe text,
    estado_dian text CHECK (estado_dian IN ('PENDIENTE', 'ACEPTADA', 'RECHAZADA', 'FALLIDA')),
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    CONSTRAINT factura_clinica_id_numero_key UNIQUE (clinica_id, numero),
    CONSTRAINT factura_total_suma CHECK (total = subtotal + total_recargos + total_impuestos),
    CONSTRAINT factura_saldo_rango CHECK (saldo BETWEEN 0 AND total),
    CONSTRAINT factura_tutor_segun_tipo CHECK ((tipo_adquiriente = 'TUTOR') = (tutor_id IS NOT NULL))
);

CREATE INDEX idx_factura_clinica_emision ON factura (clinica_id, emitida_en DESC, consecutivo DESC);

CREATE TABLE factura_linea (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id uuid NOT NULL,
    factura_id uuid NOT NULL REFERENCES factura (id),
    cargo_id uuid NOT NULL REFERENCES cargo (id),
    anulada boolean NOT NULL DEFAULT false,
    descripcion text NOT NULL,
    cantidad numeric(10,2) NOT NULL CHECK (cantidad > 0),
    precio_unitario numeric(12,2) NOT NULL CHECK (precio_unitario >= 0),
    recargo_tipo text CHECK (recargo_tipo IN ('NOCTURNO', 'FESTIVO')),
    recargo_porcentaje numeric(5,2) CHECK (recargo_porcentaje BETWEEN 0 AND 100),
    recargo_valor numeric(12,2) CHECK (recargo_valor >= 0),
    base_gravable numeric(12,2) NOT NULL CHECK (base_gravable >= 0),
    categoria_impuesto text NOT NULL CHECK (categoria_impuesto IN ('GENERAL', 'REDUCIDA', 'EXENTO', 'EXCLUIDO')),
    porcentaje_impuesto numeric(5,2) NOT NULL CHECK (porcentaje_impuesto BETWEEN 0 AND 100),
    valor_impuesto numeric(12,2) NOT NULL CHECK (valor_impuesto >= 0),
    total_linea numeric(12,2) NOT NULL,
    CONSTRAINT factura_linea_total CHECK (total_linea = base_gravable + valor_impuesto)
);

-- Un cargo está en una sola factura vigente (M3-014 pone `anulada` al anular la factura).
CREATE UNIQUE INDEX factura_linea_cargo_vigente_key
    ON factura_linea (clinica_id, cargo_id) WHERE NOT anulada;
CREATE INDEX idx_factura_linea_factura ON factura_linea (clinica_id, factura_id);

-- Cuentas por facturar: los cargos pendientes de una sede, por tutor.
CREATE INDEX idx_cargo_pendientes_por_tutor
    ON cargo (clinica_id, sede_id, tutor_id) WHERE estado = 'PENDIENTE';
