-- Feature M4-012
CREATE TABLE orden_compra (
    id uuid PRIMARY KEY,
    clinica_id uuid NOT NULL,
    sede_id uuid NOT NULL,
    proveedor_id uuid NOT NULL,
    numero text,
    direccion_entrega text NOT NULL,
    estado text NOT NULL DEFAULT 'BORRADOR',
    observaciones text,
    enviada_en timestamptz(6),
    enviada_por uuid,
    motivo_cancelacion text,
    correo_pendiente boolean NOT NULL DEFAULT false,
    correo_intento_hasta timestamptz(6),
    version integer NOT NULL DEFAULT 1,
    creado_en timestamptz(6) NOT NULL DEFAULT now(),
    creado_por uuid NOT NULL,
    actualizado_en timestamptz(6) NOT NULL DEFAULT now(),
    actualizado_por uuid NOT NULL,
    CONSTRAINT orden_compra_proveedor_id_fkey FOREIGN KEY (proveedor_id)
        REFERENCES proveedor(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_orden_compra_estado CHECK (
        estado IN ('BORRADOR', 'ENVIADA', 'RECIBIDA_PARCIAL', 'RECIBIDA', 'CANCELADA')
    ),
    CONSTRAINT ck_orden_compra_numero CHECK (
        (estado IN ('BORRADOR', 'CANCELADA') OR numero IS NOT NULL)
        AND (numero IS NULL OR numero ~ '^OC-[0-9]{6,}$')
        AND (estado <> 'BORRADOR' OR numero IS NULL)
    ),
    CONSTRAINT ck_orden_compra_cancelacion CHECK (
        estado <> 'CANCELADA' OR (motivo_cancelacion IS NOT NULL AND length(btrim(motivo_cancelacion)) > 0)
    )
);

CREATE UNIQUE INDEX uq_orden_compra_clinica_id ON orden_compra (clinica_id, id);
CREATE UNIQUE INDEX uq_orden_compra_clinica_numero ON orden_compra (clinica_id, numero);
CREATE INDEX idx_orden_compra_clinica_sede_creada ON orden_compra (clinica_id, sede_id, creado_en DESC, id DESC);
CREATE INDEX idx_orden_compra_clinica_proveedor ON orden_compra (clinica_id, proveedor_id);

CREATE TABLE orden_compra_item (
    id uuid PRIMARY KEY,
    clinica_id uuid NOT NULL,
    orden_id uuid NOT NULL,
    producto_id uuid NOT NULL,
    cantidad numeric(12,2) NOT NULL CHECK (cantidad > 0),
    costo_estimado numeric(12,2) CHECK (costo_estimado >= 0),
    cantidad_recibida numeric(12,2) NOT NULL DEFAULT 0 CHECK (cantidad_recibida >= 0),
    CONSTRAINT orden_compra_item_clinica_id_orden_id_fkey FOREIGN KEY (clinica_id, orden_id)
        REFERENCES orden_compra(clinica_id, id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT orden_compra_item_producto_id_fkey FOREIGN KEY (producto_id)
        REFERENCES producto(id) ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX uq_orden_compra_item_clinica_orden_producto
    ON orden_compra_item (clinica_id, orden_id, producto_id);

ALTER TABLE entrada_mercancia ADD COLUMN orden_compra_id uuid;
ALTER TABLE entrada_mercancia ADD CONSTRAINT entrada_mercancia_clinica_id_orden_compra_id_fkey
    FOREIGN KEY (clinica_id, orden_compra_id)
    REFERENCES orden_compra (clinica_id, id) ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX idx_entrada_orden_compra ON entrada_mercancia (clinica_id, orden_compra_id);
