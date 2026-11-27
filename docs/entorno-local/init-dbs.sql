-- Bases de los cinco servicios y sus bases de prueba (TEST_DATABASE_URL)
CREATE DATABASE plataforma;
CREATE DATABASE pacientes;
CREATE DATABASE agenda;
CREATE DATABASE facturacion;
CREATE DATABASE farmacia;
CREATE DATABASE plataforma_test;
CREATE DATABASE pacientes_test;
CREATE DATABASE agenda_test;
CREATE DATABASE facturacion_test;
CREATE DATABASE farmacia_test;

-- Extensiones que usan las features (M1-003 búsqueda sin tildes; M2-005 restricciones de exclusión)
\c pacientes
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;
\c pacientes_test
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;
\c agenda
CREATE EXTENSION IF NOT EXISTS btree_gist;
\c agenda_test
CREATE EXTENSION IF NOT EXISTS btree_gist;
