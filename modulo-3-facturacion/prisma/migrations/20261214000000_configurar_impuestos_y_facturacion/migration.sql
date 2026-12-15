-- Feature M3-001
CREATE TABLE configuracion_fiscal (
    clinica_id uuid PRIMARY KEY,
    razon_social text NOT NULL,
    nit text NOT NULL,
    digito_verificacion text NOT NULL,
    responsable_iva boolean NOT NULL,
    direccion text NOT NULL,
    ciudad text NOT NULL,
    telefono text NOT NULL,
    email text NOT NULL,
    facturacion_electronica_activa boolean NOT NULL,
    ambiente text NOT NULL CHECK (ambiente IN ('PRUEBAS', 'PRODUCCION')),
    version integer NOT NULL DEFAULT 1,
    creado_por uuid NOT NULL,
    creado_en timestamptz(6) NOT NULL,
    actualizado_por uuid NOT NULL,
    actualizado_en timestamptz(6) NOT NULL
);

CREATE TABLE tarifa_impuesto (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id uuid NOT NULL,
    categoria text NOT NULL CHECK (categoria IN ('GENERAL', 'REDUCIDA')),
    porcentaje numeric(5,2) NOT NULL CHECK (porcentaje BETWEEN 0 AND 100),
    vigente_desde date NOT NULL,
    creado_por uuid NOT NULL,
    creado_en timestamptz(6) NOT NULL,
    actualizado_por uuid NOT NULL,
    actualizado_en timestamptz(6) NOT NULL,
    CONSTRAINT tarifa_impuesto_clinica_id_categoria_vigente_desde_key
        UNIQUE (clinica_id, categoria, vigente_desde)
);

CREATE TABLE resolucion_numeracion (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id uuid NOT NULL,
    tipo_documento text NOT NULL CHECK (tipo_documento IN ('FACTURA', 'NOTA_CREDITO')),
    prefijo text NOT NULL CHECK (prefijo ~ '^[A-Z]{1,4}$'),
    numero_resolucion text,
    fecha_resolucion date,
    rango_desde bigint NOT NULL,
    rango_hasta bigint NOT NULL,
    vigente_desde date,
    vigente_hasta date,
    clave_tecnica text,
    ultimo_numero bigint NOT NULL,
    activa boolean NOT NULL DEFAULT true,
    creado_por uuid NOT NULL,
    creado_en timestamptz(6) NOT NULL,
    actualizado_por uuid NOT NULL,
    actualizado_en timestamptz(6) NOT NULL,
    CONSTRAINT resolucion_numeracion_rango_valido
        CHECK (rango_desde >= 1 AND rango_desde <= rango_hasta AND rango_hasta <= 9007199254740991),
    CONSTRAINT resolucion_numeracion_ultimo_numero_valido
        CHECK (ultimo_numero BETWEEN rango_desde - 1 AND rango_hasta)
);

CREATE INDEX idx_resolucion_numeracion_clinica_tipo_creacion
    ON resolucion_numeracion (clinica_id, tipo_documento, creado_en DESC);
CREATE UNIQUE INDEX uq_resolucion_numeracion_activa
    ON resolucion_numeracion (clinica_id, tipo_documento) WHERE activa;
