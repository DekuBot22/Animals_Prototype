-- Feature M0-002
-- M0-002 no crea tablas: usa clinica, sede, usuario y usuario_sede de la base. Solo agrega una
-- restricción que la aplicación ya cumple, para que la base también la haga cumplir.

-- El NIT se guarda normalizado: solo dígitos (sin puntos, espacios ni guion).
ALTER TABLE "clinica" ADD CONSTRAINT "clinica_nit_normalizado_check" CHECK ("nit" ~ '^[0-9]+$');
