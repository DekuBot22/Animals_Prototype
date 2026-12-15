-- Feature M3-003
CREATE TABLE festivo (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id uuid NOT NULL,
    fecha date NOT NULL,
    nombre text NOT NULL,
    origen text NOT NULL CHECK (origen IN ('CALCULADO','MANUAL')),
    creado_por uuid NOT NULL,
    creado_en timestamptz(6) NOT NULL,
    CONSTRAINT festivo_clinica_id_fecha_key UNIQUE (clinica_id, fecha)
);
