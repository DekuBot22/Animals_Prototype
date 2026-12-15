-- Feature M3-004
CREATE TABLE cargo (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id uuid NOT NULL,
    sede_id uuid NOT NULL,
    origen text NOT NULL CHECK (origen IN ('ATENCION', 'ESTANCIA', 'DISPENSACION', 'VENTA_MOSTRADOR')),
    origen_id uuid NOT NULL,
    origen_linea text NOT NULL,
    tipo text NOT NULL CHECK (tipo IN ('SERVICIO', 'PRODUCTO', 'ESTANCIA')),
    hospitalizacion_id uuid,
    tutor_id uuid,
    tutor_nombre text,
    tutor_tipo_documento text,
    tutor_numero_documento text,
    mascota_id uuid,
    mascota_nombre text,
    codigo text,
    descripcion text NOT NULL,
    cantidad numeric(10,2) NOT NULL CHECK (cantidad > 0),
    precio_unitario numeric(12,2) NOT NULL CHECK (precio_unitario >= 0),
    categoria_servicio text,
    recargo_tipo text CHECK (recargo_tipo IN ('NOCTURNO', 'FESTIVO')),
    recargo_porcentaje numeric(5,2) CHECK (recargo_porcentaje BETWEEN 0 AND 100),
    recargo_valor numeric(12,2) CHECK (recargo_valor >= 0),
    categoria_impuesto text NOT NULL CHECK (categoria_impuesto IN ('GENERAL', 'REDUCIDA', 'EXENTO', 'EXCLUIDO')),
    fecha_servicio timestamptz(6) NOT NULL,
    estado text NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE', 'FACTURADO', 'DESCARTADO')),
    factura_id uuid,
    motivo_descarte text,
    descartado_por uuid,
    creado_en timestamptz(6) NOT NULL DEFAULT now(),
    CONSTRAINT cargo_clinica_id_origen_origen_id_origen_linea_key
        UNIQUE (clinica_id, origen, origen_id, origen_linea),
    CONSTRAINT cargo_categoria_servicio CHECK ((tipo = 'SERVICIO') = (categoria_servicio IS NOT NULL)),
    CONSTRAINT cargo_recargo_completo CHECK (
        (recargo_tipo IS NULL AND recargo_porcentaje IS NULL AND recargo_valor IS NULL)
        OR (tipo = 'SERVICIO' AND recargo_tipo IS NOT NULL
            AND recargo_porcentaje IS NOT NULL AND recargo_valor IS NOT NULL)
    )
);
