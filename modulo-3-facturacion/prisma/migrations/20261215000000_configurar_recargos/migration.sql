-- Feature M3-002
CREATE TABLE regla_recargo (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id uuid NOT NULL,
    tipo text NOT NULL,
    porcentaje numeric(5,2) NOT NULL CHECK (porcentaje BETWEEN 0 AND 100),
    hora_inicio time(6),
    hora_fin time(6),
    incluye_domingos boolean,
    categorias_servicio text[] NOT NULL,
    activa boolean NOT NULL,
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    creado_por uuid NOT NULL,
    creado_en timestamptz(6) NOT NULL,
    actualizado_por uuid NOT NULL,
    actualizado_en timestamptz(6) NOT NULL,
    CONSTRAINT regla_recargo_clinica_id_tipo_key UNIQUE (clinica_id, tipo),
    CONSTRAINT regla_recargo_condicion CHECK (
        (tipo = 'NOCTURNO' AND incluye_domingos IS NULL
            AND hora_inicio IS NOT NULL AND hora_fin IS NOT NULL AND hora_inicio <> hora_fin
            AND hora_inicio < TIME '24:00' AND hora_fin < TIME '24:00'
            AND EXTRACT(SECOND FROM hora_inicio) = 0 AND EXTRACT(SECOND FROM hora_fin) = 0)
        OR (tipo = 'FESTIVO' AND incluye_domingos IS NOT NULL
            AND hora_inicio IS NULL AND hora_fin IS NULL)
    ),
    CONSTRAINT regla_recargo_categorias CHECK (
        cardinality(categorias_servicio) > 0 AND array_ndims(categorias_servicio) = 1
        AND categorias_servicio <@ ARRAY['CONSULTA','URGENCIA','VACUNACION','PROCEDIMIENTO',
                                         'CIRUGIA','LABORATORIO','IMAGENES','PELUQUERIA','OTRO']
    )
);
