<!-- Feature M3-012 -->
# Implementación del registro de pagos y devoluciones

[Especificación](../1-functional/registrar_pago.md) · [Plan y decisiones](../2-technical/plan.md#notes) · [Casos de prueba](../4-testing/TC-012-registrar-pago.md)

## Archivos por capa

Rutas desde `modulo-3-facturacion/`.

| Capa | Archivos | Requisitos |
|---|---|---|
| Dominio | `src/domain/model/caja/{pago,devolucion,sesion-caja}.ts` | FR-001 a FR-004, BR-002. Validación de importes, medios, referencia y motivo, cambio, saldo, estado y arqueo. |
| Errores | `src/domain/errors/{efectivo-insuficiente,factura-anulada,pago-excede-saldo,pago-no-encontrado,pago-ya-devuelto,referencia-requerida}.error.ts` | T005. Errores tipados 400, 404 y 409 que traduce el filtro común. Se conservan los errores de factura y caja. |
| Puertos | `src/domain/ports/in/caja/registrar-pago.use-case.ts`, `src/domain/ports/out/caja/pago.repository.port.ts`, `src/domain/ports/in/facturas/facturar-cuenta.use-case.ts` | T006 y FR-005. Cobrar, devolver, consultar y compartir el tipo de movimiento del detalle. |
| Aplicación | `src/application/services/caja/registrar-pago.service.ts`, `src/application/services/facturas/facturar-cuenta.service.ts` | FR-001 a FR-005, BR-001, NFR-001. Transacción, orden de bloqueos e historial común. |
| HTTP | `src/infrastructure/adapters/in/http/caja/registrar-pago.controller.ts` | T015, T016, T021 y T025. Roles, sede de las escrituras, cuerpos y OpenAPI. |
| Datos | `prisma/schema.prisma`, `prisma/migrations/20261221000000_registrar_pago/migration.sql` | T002 y SC-002. Relaciones, sesión obligatoria, unicidad por clínica y original, restricciones de los dos movimientos e índices de consulta. |
| Persistencia | `src/infrastructure/adapters/out/persistence/caja/{prisma-pago.repository,prisma-pagos-de-sesion}.ts` | T007, T017 y NFR-001. Consultas parametrizadas con clínica, bloqueos, inserción, actualización de factura y resumen por sesión. |
| Configuración | `src/infrastructure/config/{caja,facturas}.module.ts` | T003. Facturas exporta el acceso a pagos a Caja. Caja registra el caso de uso, el controlador y el resumen real de sesión. |
| Interfaz | `frontend/src/{App.tsx,api/pagos.ts,pages/caja/RegistrarPagoPage.tsx,pages/facturas/VistaFactura.tsx}` | T018, historias 1 y 2. Ruta protegida, formulario, historial, avisos y diálogo de devolución. |
| Pruebas | `test/support/{facturar-cuenta,pagos}.ts` y las suites de [TC-012](../4-testing/TC-012-registrar-pago.md) | Transacción y reloj en memoria, pruebas unitarias, e2e, integración y pantalla. |

## Recorrido

1. El controlador exige CAJERO y sede para escribir. El dominio comprueba el cuerpo antes de abrir la transacción. Los importes viajan como texto y se calculan con decimal.js mediante las funciones compartidas. Solo el efectivo lleva recibido y cambio. Los demás medios requieren referencia.
2. El primer bloqueo protege la caja abierta del cajero en la sede activa. Con FOR SHARE el cierre de M3-011, que usa FOR UPDATE, espera a que se confirme el pago. Si el cierre se confirma primero, la fila deja de satisfacer el filtro de apertura y se obtiene CAJA_NO_ABIERTA.
3. Para cobrar se bloquea la factura por clínica e identificador con FOR UPDATE. Se comprueban estado y saldo bajo el bloqueo. Se inserta el movimiento y se actualizan saldo, estado de pago y versión con el mismo cliente transaccional. La sede del pago procede de la caja. La factura puede proceder de cualquier sede de la clínica.
4. Para devolver se lee el pago original después de bloquear la caja y antes de bloquear la factura. Tras tomar el bloqueo de factura se comprueba si existe un reverso. Se crea una fila por el valor completo con el medio original y el motivo recortado, en la sesión de quien devuelve. Se suma ese valor al saldo. Las rutas de escritura solo permiten altas.
5. La consulta de movimientos y el detalle de factura comparten el historial. El orden estable es fecha de registro e id. El indicador devuelto se calcula buscando el reverso en la misma clínica. La fecha del movimiento procede de PostgreSQL y se presenta con el desplazamiento de la clínica. El arqueo lee por sesión, suma cada tipo por medio y resta devoluciones. El cierre comprueba ambos importes con signo antes de persistirlos.
6. La pantalla carga caja y factura en paralelo, propone el saldo y muestra el cambio previsto. Al confirmar vuelve a consultar el detalle. Conserva el mensaje si otra operación cambió el saldo o devolvió el pago. Si falta la caja de la sede, ofrece «Ir a Mi caja». La vista de impresión deja el enlace «Cobrar» fuera de la hoja.

## Decisiones y límites

Las seis decisiones de Orquestación figuran en [Notes](../2-technical/plan.md#notes). Se reutilizan la transacción, la sesión, el reloj de los dobles, la sede activa y decimal.js 10.6.0 del frontend, declarado por Orquestación. Sin dependencias adicionales ni eventos.

- **Decisión de implementación (por confirmar)**. El conflicto único de la devolución se resuelve con `ON CONFLICT (clinica_id,pago_original_id) DO NOTHING RETURNING id`. Si falta la fila devuelta se lanza PAGO_YA_DEVUELTO. PostgreSQL resuelve así la colisión que produciría 23505, sin interpretar mensajes del motor. Es el patrón de apertura de caja.
- **Decisión de implementación (por confirmar)**. Referencia y motivo se miden en puntos de código tras recortar. El carácter nulo se rechaza como DATOS_INVALIDOS porque PostgreSQL no lo admite en texto. Un recibido de tipo distinto de texto sigue el lector de importes de caja.
- El adaptador neutro sigue disponible para las pruebas previas de M3-011. La aplicación usa PrismaPagosDeSesion. La anulación de prueba se prepara en memoria mientras se implementa M3-014.

## Cómo probar

En M3, ejecutar por separado `npm run typecheck`, `npm run lint`, `npx --no-install prettier --check "src/**/*.ts" "test/**/*.ts"`, `npx jest --runInBand`, `npx jest --config ./test/jest-e2e.json --runInBand` y `npm run build`. Para validar el esquema usar `$env:DATABASE_URL="postgresql://u:p@localhost:5432/x"; npx prisma validate`. En frontend, comprobar el formato y ejecutar `npx --no-install tsc --noEmit -p .`. Orquestación ejecuta Vitest y la compilación con Vite.

Para la integración se necesita PostgreSQL aislado con las migraciones aplicadas, cliente generado y TEST_DATABASE_URL. Ejecutar `npx jest --runInBand --runTestsByPath test/integration/caja/registrar-pago.repository.spec.ts`. Se crean clínicas por prueba. Las carreras entre pagos y con el cierre necesitan dos conexiones. La primera transacción espera a observar el bloqueo de la segunda en pg_locks. La suite comprueba los importes y las sesiones persistidas.

## Rupturas controladas

Se ejecutaron en serie con `npx jest --runInBand --runTestsByPath test/unit/caja/registrar-pago.service.spec.ts -t "<selección>"`. Cada cambio se aplicó por separado y se restauraron los bytes originales en un bloque de limpieza.

| Cambio y fallo observado | SHA-256 original | SHA-256 alterado | SHA-256 restaurado |
|---|---|---|---|
| `pago.ts`, «sin cambio con TARJETA». Débito y crédito devolvieron 0.00 en lugar de null. Fallaron 2. | `95C77E45672E222A05D1D212CBFDEA501D69FB8FCEBA0C72FD94EF4E51377424` | `48C57821A195DB458C6F2751A580858EFE99810E9DA480928CDDC68BB211D796` | `95C77E45672E222A05D1D212CBFDEA501D69FB8FCEBA0C72FD94EF4E51377424` |
| `pago.ts`, «rechaza un valor mayor». Sin la comparación se aceptaron saldos de −89400.00 y −0.01. Fallaron 2. | `95C77E45672E222A05D1D212CBFDEA501D69FB8FCEBA0C72FD94EF4E51377424` | `D2AB21B80557FF5E23402F3D9229494FF69D21445AA17AF9FBC1A23AC3F72E15` | `95C77E45672E222A05D1D212CBFDEA501D69FB8FCEBA0C72FD94EF4E51377424` |
| `registrar-pago.service.ts`, «solo devuelve pagos». Omitir el control de duplicado permitió una segunda devolución con el puerto simulado. Falló 1. | `61CBDE5CFD0A9395581EA12FAB9AE1375BC6225DEDE2EBA73A8448286A0F8B74` | `20A12A901AE978187008656584D8AE7639DA2AFDC8126CA3801DB5075FE328E8` | `61CBDE5CFD0A9395581EA12FAB9AE1375BC6225DEDE2EBA73A8448286A0F8B74` |
| `registrar-pago.service.ts`, «devuelve en la caja actual». Al imponer la sesión original se recibió anterior en vez de actual. Fallaron 2. | `61CBDE5CFD0A9395581EA12FAB9AE1375BC6225DEDE2EBA73A8448286A0F8B74` | `08EFB9CFE3554665317AEE71C84733F387157C1536E6AB9467F03704E2BE126E` | `61CBDE5CFD0A9395581EA12FAB9AE1375BC6225DEDE2EBA73A8448286A0F8B74` |

### Dos rupturas para Orquestación con PostgreSQL

1. Ejecutar la integración con `-t "NFR-001"`. Guardar los bytes y SHA-256 de `prisma-pago.repository.ts`. Retirar FOR UPDATE solo en bloquearFactura. Repetir la prueba. El segundo pago podrá leer el mismo saldo, faltará la espera y podrán confirmarse dos cobros completos. Restaurar el archivo, comparar su SHA-256 y repetir la prueba.
2. Ejecutar con `-t "índice único"` sobre una base desechable. La prueba omite la comprobación previa en el servicio para exigir el respaldo de la base. Retirar en esa base la restricción `pago_clinica_id_pago_original_id_key` que crea el índice único, sin editar la migración. Repetir la prueba. Al faltar la clave de arbitraje de ON CONFLICT, la inserción ya no satisface el contrato HTTP. Recrear la restricción UNIQUE (clinica_id, pago_original_id), comprobar el esquema y repetir la prueba. Ambos ejercicios siguen pendientes.

## Correcciones de auditoría de M3-012

Las dos entradas inválidas se comprueban por HTTP antes de registrar el pago. En `sesion-caja.ts`, `efectivoEsperado` valida el máximo para la consulta y el cierre. La diferencia usa la misma validación. Pasaron las 17 e2e de registro y las 24 unitarias de apertura y cierre. Cada alteración hizo fallar su prueba por separado.

| Ruptura detectada | SHA-256 original | Alterado | Restaurado |
|---|---|---|---|
| Aceptar CHEQUE como efectivo. El caso de medio obtuvo 201. | `95c77e45672e222a05d1d212cbfdea501d69fb8fceba0c72fd94ef4e51377424` | `4c876b96cb568304a962bba5fa8dde4b20adb4d1cd3026b567915529befc5a25` | `95c77e45672e222a05d1d212cbfdea501d69fb8fceba0c72fd94ef4e51377424` |
| Suplir recibido con valor. El caso de recibido obtuvo 201. | `95c77e45672e222a05d1d212cbfdea501d69fb8fceba0c72fd94ef4e51377424` | `87d79f1cbcc0d9fa4b1ed7252679fba585a9e4e03b5342f5de5631e8cb36e04d` | `95c77e45672e222a05d1d212cbfdea501d69fb8fceba0c72fd94ef4e51377424` |
| Omitir el tope del esperado. «Mi caja» devolvió 10000000000.00. | `161f2be01c9519fb0aaa56be703452dad9b537df54b08980d596771e72de4143` | `61e16d344ef2e5ccf8cbee5ed2ad2b2f95f770b914156f63f62cc2e51b5a31f5` | `161f2be01c9519fb0aaa56be703452dad9b537df54b08980d596771e72de4143` |
