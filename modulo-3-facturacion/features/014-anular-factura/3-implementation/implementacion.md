<!-- Feature M3-014 -->
# Implementación de «Anular factura»

[Especificación](../1-functional/anular_factura.md) · [Plan y decisiones](../2-technical/plan.md#notes) · [Casos de prueba](../4-testing/TC-014-anular-factura.md)

## Archivos por capa

Rutas desde `modulo-3-facturacion/`.

| Capa | Archivos | Cobertura |
|---|---|---|
| Dominio | `src/domain/model/facturas/nota-credito.ts`, `src/domain/errors/factura-con-pagos.error.ts`, `src/domain/model/facturas/{calculadora-cufe,transmision,factura}.ts` | T004, T005, T019, BR-001, BR-002. `leerSolicitudAnulacion` valida el cuerpo; `NotaCredito` decide si se liberan los cargos (nunca en una venta de mostrador), si la factura es anulable o refacturable y arma la nota por el total. `calcularCude` reutiliza la fórmula del CUFE. `FACTURA_CON_PAGOS` es 409. |
| Puertos | `src/domain/ports/in/facturas/{anular-factura,facturar-cuenta}.use-case.ts`, `src/domain/ports/out/facturas/{nota-credito.repository,transmision-documento.repository,factura.repository}.port.ts` | T006. Entrada con una operación; salida con el acceso a datos de `nota_credito`. El de transmisiones suma `datosNotaCredito` y `crearNotaCredito`; el de facturas suma `estadoDian`. |
| Aplicación | `src/application/services/facturas/{anular-factura,emision-factura,facturar-cuenta}.service.ts` | FR-001 a FR-005, T015, T020, NFR-001. Orden fijo de bloqueos en una transacción. Las otras dos entregan el estado DIAN real en la emisión y los campos nuevos del detalle. |
| Persistencia | `src/infrastructure/adapters/out/persistence/facturas/{prisma-nota-credito,prisma-transmision-documento,prisma-factura}.repository.ts`, `prisma/schema.prisma`, `prisma/migrations/20261224000000_anular_factura/migration.sql` | T002, T007, SC-001. SQL con `clinica_id` en cada sentencia, `FOR UPDATE` en la factura y en los cargos (`ORDER BY id`) y `emitida_en` de PostgreSQL. |
| Efecto y correo | `src/infrastructure/adapters/out/facturas/efecto-transmision.ts`, `src/infrastructure/adapters/out/correo/smtp-correo-factura.ts` | FR-005. La rama `NOTA_CREDITO` calcula el CUDE y crea la transmisión; ya no lanza ningún error. El correo dice «Nota crédito», «Anula la factura» y «CUDE». |
| Entrada HTTP | `src/infrastructure/adapters/in/http/facturas/{anular-factura.controller,anular-factura.dto}.ts` | T014, T022. `POST /api/facturas/{facturaId}/anulacion`, solo `ADMIN_CLINICA`, con sede, 201. |
| Configuración | `src/infrastructure/config/{facturas.module,entorno}.ts`, `.env.example`, `test/support/{jest-env,e2e-env}.ts` | T003. Registro del caso de uso y del acceso a datos; `FE_PIN_SOFTWARE` (por defecto `12345`), solo de M3. |
| Frontend | `frontend/src/api/{anulaciones,facturas}.ts`, `frontend/src/pages/facturas/{AnularFacturaPage,VistaFactura}.tsx`, `frontend/src/App.tsx` | T016. Pantalla en `/caja/facturas/:id/anular`, botón «Anular» en la factura y su nota crédito cuando está anulada. |
| Pruebas | `test/support/{anular-factura,facturar-cuenta,transmisiones}.ts`, `test/unit/facturas/{anular-factura.service,transmitir-factura-electronica.service}.spec.ts`, `test/e2e/anular-factura.e2e-spec.ts`, `test/integration/facturas/anular-factura.repository.spec.ts`, `frontend/src/pages/facturas/{AnularFacturaPage,FacturarCuentaPage}.test.tsx` | Escenarios de la spec, límites, roles, errores, transmisión, NFR-001, SC-001 y SC-002. |

## Recorrido

1. **Entrada.** El caso de uso valida el cuerpo (400 con el campo) y, si se refactura a `TUTOR`, consulta el tutor a M1 antes de abrir la transacción: salen `TUTOR_NO_ENCONTRADO` y `PACIENTES_NO_DISPONIBLE` sin bloqueos.
2. **Factura.** Se bloquea con `FOR UPDATE` filtrada por clínica. Reglas en este orden: id inexistente, 404; `ANULADA`, 409 sea cual sea la versión; versión distinta, 409 `VERSION_EN_CONFLICTO`; algún `PAGO` sin `DEVOLUCION`, 409 `FACTURA_CON_PAGOS`; refacturar una venta de mostrador, 400 en `refacturar`.
3. **Siembra y cargos.** Solo al refacturar se toma el bloqueo de siembra de M3-010 (reentrante). Después se bloquean los cargos de las líneas vigentes con `ORDER BY id FOR UPDATE`, el mismo orden que la emisión.
4. **Nota crédito.** Se toma el consecutivo de `NOTA_CREDITO` (sin resolución, `SIN_RESOLUCION_VIGENTE`) y se inserta la nota por el total de la factura, con la sede activa.
5. **Efectos sobre la factura y los cargos.** La factura pasa a `ANULADA` con saldo 0 y versión + 1; sus líneas quedan `anulada = true`, que libera el índice único `factura_linea_cargo_vigente_key`; los cargos quedan `PENDIENTE` o `DESCARTADO` (siempre `DESCARTADO` en una venta de mostrador).
6. **Refacturación.** Si se pidió, `EmisionFacturaService.emitir` crea la factura nueva con los mismos cargos, el adquiriente nuevo y la tarifa vigente de ese día; después se guarda `factura_reemplazo_id`.
7. **Transmisión.** El efecto `NOTA_CREDITO` crea la transmisión con el CUDE si la facturación electrónica está activa. El proceso de M3-013 la envía y copia su estado a `nota_credito`; el correo de una nota aceptada va al adquiriente de la factura anulada.
8. **Respuesta.** 201 `{ notaCreditoId, numero, facturaReemplazo? }`. Cualquier fallo anterior revierte todo, incluidos los dos consecutivos (NFR-001).

## Decisiones y límites

**Decisiones de diseño.** Están en las Notes del plan, como «Decisión de diseño (por confirmar con el equipo)»: tabla y restricciones, entrada, orden de bloqueos, sede, cargos, estado de pago, CUDE, detalle, pantalla y existencias.

**Decisión de implementación (por confirmar).**
- La anulación no actualiza filas existentes de `transmision_documento`; así no hay cruce con el proceso de M3-013, que bloquea la transmisión y luego el documento.
- El doble en memoria de la nota crédito vive en `test/support/anular-factura.ts` y comparte el almacén con las demás pruebas de facturación; no reproduce el índice único parcial de líneas: lo cubre la integración con PostgreSQL.
- Sin dependencias nuevas.

**Sin verificar aquí.** Todo lo que necesita PostgreSQL: la migración y `prisma migrate diff`, el SQL de `prisma-nota-credito.repository.ts`, los bloqueos y su orden, NFR-001 y SC-001/SC-002 con la base, y la ausencia de `40P01`. Las pruebas están escritas en `test/integration/facturas/anular-factura.repository.spec.ts`; las corre el orquestador. Tampoco se corrieron aquí RabbitMQ ni Mailpit (esta feature no publica ni consume eventos).

**Contrato por aclarar.** Ninguno. No cambia `docs/contratos-integracion.md`.

## Correcciones de la auditoría

1. **Devolución tras anular (T013).** En `test/integration/facturas/anular-factura.repository.spec.ts`, el segundo intento usa «Devolución repetida». Cumple los 10 a 500 caracteres de M3-012 y permite comprobar el 409 `PAGO_YA_DEVUELTO`. Se conserva «Pago contra anulación» sin cambios.
2. **Estado visible (T016).** En `frontend/src/pages/facturas/`, `FacturasEmitidas.tsx` muestra el indicador «Anulada» y `VistaFactura.tsx` imprime «Estado: Anulada» y conserva la nota crédito. Las dos pruebas nuevas de `AnularFacturaPage.test.tsx` parten de una factura anulada con saldo cero y pago pendiente. Siguen intactos el backend y los filtros `estado` y `estadoPago`.
3. **Refacturación.** Se corrigió el nombre de la prueba de empresa con NIT. Ya comprobaba el número `FE-2`. El resultado lo muestra sin enlace porque no existe una ruta de detalle. El detalle conserva la relación mediante `notaCredito` y `reemplazaA`.
4. **Doble clic.** La prueba nueva comprueba que se deshabilita el botón y que se envía una sola petición. Tras los dos clics, simula también un envío directo del formulario antes de recibir la respuesta. Así se comprueba la condición `ocupado` de `enviar` aunque el botón ya bloquee el segundo clic.
5. **Conflicto de versión.** Solo se documentó el comportamiento actual. La recarga conserva el aviso, reinicia el formulario y descarta la observación. Las tres decisiones de diseño quedan en las [Notes del plan](../2-technical/plan.md#notes).

### Rupturas de la auditoría para el orquestador

Se prepararon las alteraciones sobre copias en memoria y se contrastaron los SHA-256 con los originales intactos. **El orquestador las ejecutó el 17-dic-2026: las 5 fallan como se esperaba y los SHA-256 de las copias alteradas coinciden con los de la tabla. Cada archivo se restauró con su SHA-256 original.** Para cada fila, copiar el archivo fuera del proyecto, guardar su SHA-256, aplicar solo el cambio indicado y registrar el SHA-256 alterado. Ejecutar la prueba, comprobar el fallo esperado, restaurar los bytes originales incluso si falla el comando, comparar el SHA-256 y repetir en verde.

Para la primera fila, con PostgreSQL de pruebas, ejecutar `npx jest --runInBand --runTestsByPath test/integration/facturas/anular-factura.repository.spec.ts`. Para las demás, desde `frontend/`, ejecutar `npx --no-install vitest run src/pages/facturas/AnularFacturaPage.test.tsx`.

| Archivo y alteración aislada | Fallo esperado | SHA-256 de la copia alterada en memoria |
|---|---|---|
| `anular-factura.repository.spec.ts`, volver de «Devolución repetida» a «Otra vez» | «Devolución tras anular» recibe 400 por longitud en vez del 409. | `E508E8B39F981B1BA423CE3282DF8EEB9292EDCE8CF40808981339410A95DB5E` |
| `FacturasEmitidas.tsx`, comparar `f.estado` con `'EMITIDA'` en el indicador | «La lista muestra el indicador Anulada» encuentra «Pendiente» en la fila. | `39F5FE7E920C3F296BF8F6C514F9E6DA9D4D9A40FB23C33A034727F077730D97` |
| `VistaFactura.tsx`, comparar `factura.estado` con `'EMITIDA'` en la hoja | «La hoja muestra Estado: Anulada» pierde el estado esperado y muestra el de pago. | `FE3C7B8EE20EADDEF283CEFF7A806621D8280755B83DB2401E261BAD7693746B` |
| `AnularFacturaPage.tsx`, sustituir `{resultado.facturaReemplazo.numero}` por `{resultado.numero}` | «Refactura a una empresa con NIT» no encuentra la frase con `FE-2`. | `7814D31BF3990096851A5FBC8DC28233471D56B9A91AEEEA44BE115BDB7BD993` |
| `AnularFacturaPage.tsx`, quitar solo `ocupado \|\| ` del `if` de `enviar`, manteniendo `disabled` | «Un doble clic en Anular factura» cuenta dos POST en vez de uno. | `5FF68BE40EC8DC48E25506257A934F5ECD1D6CEAF0C12854A091F6AFBED920BB` |

## Cómo probar y resultados anteriores a la auditoría

Desde `modulo-3-facturacion`, de uno en uno: `npm run typecheck`, `npm run lint`, `npx --no-install prettier --check "src/**/*.ts" "test/**/*.ts"`, `npx jest --runInBand`, `npx jest --config ./test/jest-e2e.json --runInBand` y `npm run build`. En esta corrida: Jest 948 de 1091 (143 omitidas, las de PostgreSQL y RabbitMQ; 57 suites pasadas y 15 omitidas) y 335 de 335 e2e en 18 suites. En `frontend/`: `npx --no-install vitest run --maxWorkers=2 --minWorkers=1` dio 134 de 134 en 18 archivos, y `npx --no-install tsc --noEmit -p .`, `npx --no-install prettier --check "src/**/*.{ts,tsx}"` y `npm run build` terminaron bien.

Orquestación con Docker: aplicar las migraciones en una base de pruebas, comprobar que `prisma migrate diff` quede vacío y correr `_orquestacion/pruebas-reales.ps1 -Modulos facturacion`. La integración necesita `TEST_DATABASE_URL`; `beforeAll` y `afterAll` tienen límites de tiempo explícitos.

## Rupturas controladas de la implementación inicial

Cada una se aplicó sobre una copia: se guardó el original fuera del proyecto, se alteró, se corrió la prueba, se restauraron los bytes y se compararon los SHA-256 (el restaurado coincide con el original en todas).

| Cambio y prueba que lo detectó | SHA-256 original | SHA-256 alterado | SHA-256 restaurado |
|---|---|---|---|
| `nota-credito.ts`: `liberaCargos` devuelve `liberarCargos` sin mirar el origen (se liberan los cargos de una venta de mostrador). Fallaron 2 unitarias: «una venta de mostrador descarta los cargos aunque se pida liberarlos…» y «liberaCargos y emitir». | `815D6DB65EFA5424E1A40BF4346FC68FDF2F00FB6B1AEC711908230D32E640E7` | `39FBF7CAF39A5BA45BF2A9977BA558A1A239E84604C43CD5DBB7EE71D1AAA16E` | `815D6DB65EFA5424E1A40BF4346FC68FDF2F00FB6B1AEC711908230D32E640E7` |
| `anular-factura.service.ts`: se ignora `tienePagosVigentes` (se permite anular con pagos vigentes). Falló la e2e «Con pagos: se rechaza con el aviso y no cambia nada…». | `9C2907DFA8BACC8A54AEC872FE22A6544BDD59246E71CFC91BEF147A43F12525` | `5F7BBC034F5F81244FE0D4A9B3443DC760FC0A4E3E8A806571C5D72A46606A9F` | `9C2907DFA8BACC8A54AEC872FE22A6544BDD59246E71CFC91BEF147A43F12525` |
| `nota-credito.ts`: la nota crédito lleva `total: '1.00'` en lugar del total de la factura. Fallaron 3 e2e: «Anular», «Refacturar recalcula los impuestos…» y «Venta de mostrador». | `815D6DB65EFA5424E1A40BF4346FC68FDF2F00FB6B1AEC711908230D32E640E7` | `961418368171D108F318AFC35C6B225C572E06B8F0DC21FCE2F96CAF8CA9F685` | `815D6DB65EFA5424E1A40BF4346FC68FDF2F00FB6B1AEC711908230D32E640E7` |
| `anular-factura.service.ts`: no se llama a `anularLineas` (las líneas siguen vigentes). Fallaron 5 e2e: «Anular», «Refacturar», «Refacturar al tutor…», «Refacturar recalcula…» y «refacturar con la facturación activa…». | `9C2907DFA8BACC8A54AEC872FE22A6544BDD59246E71CFC91BEF147A43F12525` | `63A74D8DE9D9FC2C17F2D1F471DADD711BFFD7CDF692B29B4313ADBD69D89A88` | `9C2907DFA8BACC8A54AEC872FE22A6544BDD59246E71CFC91BEF147A43F12525` |

Las rupturas de las correcciones de M3-013 están en [su implementación](../../013-transmitir-factura-electronica/3-implementation/implementacion.md#rupturas-de-estas-correcciones).

### Rupturas para Orquestación con PostgreSQL

Aplicar por separado, guardar el SHA-256 alterado, restaurar siempre los bytes originales y repetir en verde `npx jest --runInBand --runTestsByPath test/integration/facturas/anular-factura.repository.spec.ts`. SHA-256 inicial de `prisma-nota-credito.repository.ts`: `F38C85AE9A15AA9A66EE4D610461E0827AF3E9A7DB03FF69B7E6613EFFC1465C`.

1. Quitar `FOR UPDATE` del `SELECT` de `bloquearFactura`. Debe fallar **SC-001**: cuatro anulaciones simultáneas dejarían de ser «un 201 y tres 409 `FACTURA_ANULADA`» (las demás chocarían con la restricción única o con el consecutivo) y fallaría también «Pago contra anulación».
2. Quitar la llamada a `anularLineas` del servicio o el `UPDATE factura_linea` del acceso a datos. Debe fallar **SC-002**: la refacturación choca con `factura_linea_cargo_vigente_key` (23505) y la prueba «SC-002: refacturar deja cada cargo en una sola factura vigente» falla.
3. Quitar `ORDER BY c.id` de `bloquearCargos`. Puede dejar de fallar siempre (el interbloqueo depende del momento); la protege la prueba unitaria del orden de bloqueos, y la integración «Refacturar contra facturar a la vez» exige que no haya `40P01`.
