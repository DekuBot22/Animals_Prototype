<!-- Feature M3-013 -->
# Implementación de «Transmitir factura electrónica»

[Especificación](../1-functional/transmitir_factura_electronica.md) · [Plan y decisiones](../2-technical/plan.md#notes) · [Casos de prueba](../4-testing/TC-013-transmitir-factura-electronica.md)

## Archivos por capa

Rutas desde `modulo-3-facturacion/`.

| Capa | Archivos | Cobertura |
|---|---|---|
| Dominio | `src/domain/model/facturas/{transmision,calculadora-cufe}.ts`, `src/domain/errors/transmision-no-permitida.error.ts` | T004, T005, T015, T025, FR-003. `Transmision` decide el resultado de cada envío (estado, reintentos y espera de 1, 2, 4, 8 y 16 minutos). `CalculadoraCufe` es un servicio puro con SHA-384. El error es `TRANSMISION_NO_PERMITIDA` (409). |
| Puertos | `src/domain/ports/in/facturas/transmitir-factura-electronica.use-case.ts`, `src/domain/ports/out/facturas/{transmision-documento.repository,proveedor-factura-electronica}.port.ts` | T006, T018. Entrada con cuatro operaciones (`procesar`, `consultar`, `reintentar`, `listar`). Salida: acceso a datos, `ProveedorFacturaElectronica`, `CorreoFactura` y la falla tipada `FallaComunicacion`. |
| Aplicación | `src/application/services/facturas/transmitir-factura-electronica.service.ts` | FR-002 a FR-005, NFR-001. Envío fuera de toda transacción con tiempo límite de 10 s, guardado en una transacción corta y correo después de confirmar. |
| Persistencia | `src/infrastructure/adapters/out/persistence/facturas/prisma-transmision-documento.repository.ts`, `prisma/schema.prisma`, `prisma/migrations/20261223000000_transmitir_factura_electronica/migration.sql` | T002, T007, NFR-002. SQL con `clinica_id` en cada sentencia; reclamo con `FOR UPDATE SKIP LOCKED`, lote de 50 y plazo de 5 minutos. |
| Efecto y proveedor | `src/infrastructure/adapters/out/facturas/{efecto-transmision,simulador-proveedor-fe}.ts` | T016, T018, T024. El efecto reemplazó al neutro de M3-010 (archivo borrado) y corre en la transacción de la emisión. M3-014 lo amplía a las notas crédito (CUDE). El simulador usa dos sufijos configurables. |
| Correo | `src/infrastructure/adapters/out/correo/smtp-correo-factura.ts` | FR-004. `nodemailer` con texto y HTML escapado, sin PDF. |
| Proceso | `src/infrastructure/adapters/in/scheduler/transmision-fe.job.ts` | T017, FR-002. `@Cron('* * * * *')`, apagable con `TRANSMISION_FE_ACTIVA=false`. |
| Entrada HTTP | `src/infrastructure/adapters/in/http/facturas/transmitir-factura-electronica.controller.ts` | T014, T022, T023, T026. Tres endpoints con roles, sin sede, ejemplos y errores en OpenAPI. |
| Configuración | `src/infrastructure/config/{facturas.module,entorno,modulo.config}.ts`, `.env.example` | T003. Registro del efecto, el proveedor, el correo, el proceso y el caso de uso; `configurarTransmision` valida `SMTP_URL`, `SMTP_REMITENTE` y `TRANSMISION_FE_ACTIVA`. |
| Frontend | `frontend/src/api/transmisiones.ts`, `frontend/src/pages/facturas/{TransmitirFacturaElectronica,TransmisionesPage,estadosTransmision,Transmisiones.test}.ts(x)`, `VistaFactura.tsx`, `frontend/src/lib/roles.ts`, `frontend/src/App.tsx` | T019, FR-005. Componente dentro de la vista de la factura y pantalla «Transmisiones» en `/caja/transmisiones` para `ADMIN_CLINICA`. |
| Pruebas | `test/support/{transmisiones,facturar-cuenta,jest-env,e2e-env}.ts`, `test/unit/facturas/transmitir-factura-electronica.service.spec.ts`, `test/e2e/transmitir-factura-electronica.e2e-spec.ts`, `test/integration/facturas/transmitir-factura-electronica.repository.spec.ts` | Los seis escenarios de la spec, roles, panel, NFR-001, NFR-002, SC-001 y SC-002. |

Corrección de M3-005 hecha en el mismo encargo: `campos-evento.ts`, `leer-alta.ts` y `cargos.module.ts` (ver `features/005-liquidar-estancia-hospitalaria/3-implementation/implementacion.md`).

Dependencias nuevas (agregadas por el orquestador a `package.json`, sin tocarlas aquí): `nodemailer` 6.10.1 y `@types/nodemailer` 6.4.17, las mismas versiones de M2.

## Recorrido

1. **Emisión.** `EmisionFacturaService` (M3-010 y M3-008) ejecuta los efectos con el `tx` de la emisión. `EfectoTransmision` lee la configuración fiscal. Con la facturación electrónica inactiva no hace nada y la factura queda sin estado DIAN (la API responde `NO_APLICA`). Activa y sin clave técnica en la resolución lanza `CONFIGURACION_FISCAL_INCOMPLETA` (409) y la emisión completa se revierte, incluido el consecutivo. Activa y con clave técnica calcula el CUFE, inserta la transmisión `PENDIENTE` y copia `cufe` y `estado_dian = 'PENDIENTE'` en la factura. Nunca llama al proveedor (NFR-001).
2. **Reclamo.** Cada minuto el proceso ejecuta una sola sentencia que mueve `proximo_intento_en` cinco minutos adelante para hasta 50 transmisiones `PENDIENTE` vencidas, ordenadas por `proximo_intento_en` e `id`, con `FOR UPDATE SKIP LOCKED`. Dos instancias reciben lotes distintos (NFR-002). Si una instancia muere después de reclamar, la transmisión vuelve a intentarse al vencer el plazo.
3. **Envío.** Cada transmisión reclamada se envía al proveedor fuera de toda transacción, con un tiempo límite de 10 s que cuenta como falla de comunicación.
4. **Resultado.** Una transacción actualiza la transmisión con `WHERE estado = 'PENDIENTE' AND intentos = <los reclamados>` y refleja el estado en la factura, filtrando por `clinica_id`. `ACEPTADA` guarda los mensajes y `aceptada_en = now()`. `RECHAZADA` guarda los mensajes. Una falla de comunicación con `intentos < 5` suma un reintento y programa la espera `2^(intentos-1)` minutos (1, 2, 4, 8 y 16); con `intentos = 5` pasa a `FALLIDA` (seis envíos como máximo). Si otra instancia ya resolvió la fila, `guardar` devuelve `false` y no hay correo duplicado.
5. **Correo.** Solo al quedar `ACEPTADA`, después de confirmar la transacción y si el adquiriente tiene correo, se envía la factura por SMTP. Si el envío falla se registra una advertencia y la transmisión sigue `ACEPTADA`.
6. **Consulta y reintento.** `GET /api/facturas/{id}/transmision` devuelve `NO_APLICA` calculado cuando no hay transmisión. `POST /api/transmisiones/{id}/reintentar` hace un `UPDATE ... WHERE estado = 'FALLIDA'` (intentos en cero, vencimiento inmediato, factura en `PENDIENTE`) y responde 202; cualquier otro caso es 409 `TRANSMISION_NO_PERMITIDA`. `GET /api/transmisiones` es el panel con filtros y paginación.

### Cambios en M3-010 (`estadoDian`)

`GET /api/facturas/{id}` y la lista de facturas ya devolvían `estadoDian` con `NO_APLICA` cuando la columna es nula. Con M3-013 la columna guarda el estado real y esas respuestas lo devuelven sin cambiar su código ni sus pruebas. El efecto neutro (`efecto-emision-neutro.ts`) se borró en M3-014: ya nada lo usaba.

## Decisiones y límites

**Decisiones de diseño.** Están en las Notes del plan, como «Decisión de diseño (por confirmar con el equipo)»: columnas y restricciones de la tabla, fórmula del CUFE y valores de cada campo, efecto de emisión, proveedor y simulador, proceso y reclamo, correo y variables de entorno, endpoints (404 en la consulta, 409 en el reintento) y pantallas.

**Decisión de implementación (por confirmar).**
- `Transmision.sinConexion` y `Transmision.respondida` son el único lugar donde se decide el estado resultante; el acceso a datos solo lo escribe.
- `guardar` agrega `AND intentos = <reclamados>` al `WHERE`, además de `estado = 'PENDIENTE'`, para que un resultado tardío de una instancia que perdió el plazo de 5 minutos no pise el reintento programado por otra.
- `datosFactura` reutiliza `PrismaFacturaRepository` y `PrismaFacturaLineaRepository` de M3-010 enlazados al cliente de la emisión (`clienteDe(tx)`), para leer filas aún sin confirmar sin abrir otra conexión.
- `proximoIntentoEn` solo se devuelve con la transmisión `PENDIENTE`.
- El contenido guardado no incluye la clave técnica.

**Hueco cerrado en M3-014.** La respuesta de `POST /api/facturas` decía `estadoDian: "NO_APLICA"` aunque la transmisión quedara `PENDIENTE`. Ahora `EmisionFacturaService.emitir` lee el estado real con el `tx` después de los efectos y lo devuelve en `FacturaEmitida`; la firma de `EfectoEmisionDocumento` no cambió. La venta de mostrador no devuelve ese campo.

**Sin verificar aquí.** Todo lo que necesita PostgreSQL o Mailpit: la migración y `prisma migrate diff`, el SQL de reclamo, de guardado, de reintento, de consulta y del panel, el aislamiento entre clínicas, la prueba de dos procesos simultáneos, SC-001 y SC-002, y la llegada real del correo. Las pruebas están escritas en `test/integration/facturas/transmitir-factura-electronica.repository.spec.ts` y las corre el orquestador.

## Cómo probar

Desde `modulo-3-facturacion`, de uno en uno: `npm run typecheck`, `npm run lint`, `npx --no-install prettier --check "src/**/*.ts" "test/**/*.ts"`, `npx jest --runInBand`, `npx jest --config ./test/jest-e2e.json --runInBand` y `npm run build`. En esta corrida (con las correcciones de M3-014): Jest 948 de 1091 (143 omitidas, las de PostgreSQL y RabbitMQ), 57 suites pasadas y 15 omitidas; e2e 335 de 335 en 18 suites. De M3-013: 22 unitarias y 13 e2e. En `frontend/`: `npx --no-install vitest run --maxWorkers=2 --minWorkers=1` dio 134 de 134 (11 de `Transmisiones.test.tsx`), `npx --no-install tsc --noEmit -p .` y `npx --no-install prettier --check "src/**/*.{ts,tsx}"` sin errores y `npx --no-install vite build` terminó bien.

Orquestación con Docker: aplicar las migraciones en una base de pruebas, comprobar que `prisma migrate diff` quede vacío, y correr `_orquestacion/pruebas-reales.ps1 -Modulos facturacion` con Mailpit. La integración define `TEST_DATABASE_URL`, y con `TEST_SMTP_URL` (y opcionalmente `TEST_MAILPIT_URL`, por defecto `http://localhost:8025`) comprueba el correo real con la API de Mailpit; sin `TEST_SMTP_URL` usa un correo falso. `beforeAll` y `afterAll` tienen límites de tiempo explícitos.

## Rupturas controladas

Cada cambio se aplicó con un script fuera del proyecto que guarda una copia del archivo, altera una sola línea, corre la prueba y restaura la copia. Los SHA-256 restaurados coinciden con los originales. Unitarias con `npx jest --runInBand <archivo>`; e2e con `--config ./test/jest-e2e.json`.

| Ruptura y prueba que la detectó | SHA-256 original | SHA-256 alterado | SHA-256 restaurado |
|---|---|---|---|
| `calculadora-cufe.ts`: se intercambió el orden de `nit` y `numeroDocumento` en la concatenación. Fallaron 2 unitarias: «CUFE del anexo técnico» y «Activa con CUFE propio…». | `0aa9575a1f68c912c750bb4212d2c339529c1a13126c1da1ad6d209bd6e02c8e` | `61d3ce863bccbeae5a26ce008070842a73af51117aaef08df623b565375fa524` | `0aa9575a1f68c912c750bb4212d2c339529c1a13126c1da1ad6d209bd6e02c8e` |
| `transmision.ts`: el paso a `FALLIDA` en el quinto reintento solo ocurría con `intentos === 99`. Falló 1 unitaria («Sin conexión termina FALLIDA en el sexto envío») y 2 e2e (las que agotan los reintentos: «Sin conexión» y «Reintento»). | `e0887932a97c4b7c7dd87d607204b4528f413261b9e1a20ce024d3c2fb250525` | `be4de14dbfec48e5c3f35ee62875de0a2088c8f12f3fa3670aa10d2e70ddf3bf` | `e0887932a97c4b7c7dd87d607204b4528f413261b9e1a20ce024d3c2fb250525` |
| `prisma-transmision-documento.repository.ts`: el reintento aceptaba `estado IN ('FALLIDA','ACEPTADA')`. Falló 1 unitaria («reintento SQL condicionado por clínica y estado FALLIDA»). | `c28a7b49c27b2292701ba3ffa88704133cb7da455d5aa9a38306cc1c4aea4377` | `dfb956f185f42e9c84b3f34b265390d2b50d31bb0c74ffc92d25a32df7be183d` | `c28a7b49c27b2292701ba3ffa88704133cb7da455d5aa9a38306cc1c4aea4377` |
| `test/support/transmisiones.ts` (el doble en memoria del acceso a datos): el reintento aceptaba también `ACEPTADA`. Falló 1 e2e: «No permitido». | `7d0de92e46f7a084e91ca32cbf4fc9b3eb7d9d7b9dc835354555393181802f66` | `921a67e4c32d33b23171641ab8a47fd1e87dd3b0bd974b66cbca5bb50b061809` | `7d0de92e46f7a084e91ca32cbf4fc9b3eb7d9d7b9dc835354555393181802f66` |
| `efecto-transmision.ts`: se quitó la comprobación `if (!config.facturacionElectronicaActiva) return;`, de modo que se crea la transmisión con la facturación inactiva. Falló 1 unitaria («Inactiva sin transmisión») y 1 e2e («Inactiva»). | `bb8287f8d2aff5d8a87b1ee7acdd3c44507edd075d66b9d69eeb717ca986c3fb` | `cb48e429131a449b702e20132a61f2fa2d134173b16651229577c8c0d10d9445` | `bb8287f8d2aff5d8a87b1ee7acdd3c44507edd075d66b9d69eeb717ca986c3fb` |
| `prisma-transmision-documento.repository.ts`: el reclamo perdió `SKIP LOCKED` (`FOR UPDATE` a secas). Falló 1 unitaria («reclama hasta 50 pendientes vencidas con bloqueo y plazo…»), que comprueba el texto del SQL. | `c28a7b49c27b2292701ba3ffa88704133cb7da455d5aa9a38306cc1c4aea4377` | `98e2fa4efc8f469efacb422e6f2374462c9a09f964ca82407d461c5d161162d0` | `c28a7b49c27b2292701ba3ffa88704133cb7da455d5aa9a38306cc1c4aea4377` |

Al terminar todos los archivos quedaron con su SHA-256 original y la selección completa pasó.

### Ruptura pendiente para Orquestación con PostgreSQL

La unitaria de la última fila solo mira el texto del SQL. Para comprobar el efecto real (NFR-002):

1. Guardar el original de `prisma-transmision-documento.repository.ts` y su SHA-256.
2. Quitar `SKIP LOCKED` del reclamo (o, como variante, dejar el reclamo sin mover `proximo_intento_en` cinco minutos).
3. Correr la integración con `-t "dos procesos simultáneos|dos reclamos simultáneos|plazo de 5 minutos"`. Debe fallar: sin `SKIP LOCKED` el segundo reclamo espera al primero o repite filas, y el proveedor recibe más de 100 envíos o los lotes no son de 50 distintos; sin el plazo, la fila queda reclamable de inmediato.
4. Registrar el SHA-256 alterado, restaurar el original, comparar y repetir los casos en verde.

Resultado del orquestador, 16-dic-2026: sin el plazo de 5 minutos falla «si un proceso muere tras reclamar». Sin `SKIP LOCKED` la integración seguía en verde; por eso se agregó «Filas bloqueadas» (sección siguiente y T028 del plan).

## Correcciones de la auditoría (hechas con M3-014)

Todas con pruebas escritas. Lo verificado aquí (sin PostgreSQL, Mailpit ni Vite fuera del sandbox): Jest, e2e y Vitest; ver el informe de M3-014 para los números.

1. **`SKIP LOCKED`.** Prueba de integración «Filas bloqueadas»: una transacción abierta bloquea con `FOR UPDATE` algunas transmisiones `PENDIENTE` vencidas y `reclamar()` debe devolver las demás sin esperar (límite de 2 s con `Promise.race`; la transacción se cierra siempre). Se corrigió el comentario de «dos procesos simultáneos».
2. **`estadoDian` en `POST /api/facturas`.** `EmisionFacturaService.emitir` lo lee con el `tx` (`FacturaRepositoryPort.estadoDian`) y `FacturarCuentaService.emitir` lo devuelve. Prueba e2e: `PENDIENTE` con la facturación activa y `NO_APLICA` con la inactiva; las de M3-010 siguen dando `NO_APLICA`.
3. **Archivo neutro.** `efecto-emision-neutro.ts` se borró tras confirmar con `grep` que ningún archivo de `src` ni de `test` lo importaba.
4. **Error inesperado del proveedor.** Cualquier error que no sea `FallaComunicacion` suma un reintento (`Transmision.sinConexion`) con aviso sin datos del adquiriente. Pruebas unitaria y e2e: `PENDIENTE` con `intentos = 1` y `FALLIDA` tras seis envíos.
5. **Guarda de `guardar`.** Tres pruebas de integración: `guardar` de una fila ya reclamada devuelve `false` y deja la fila y la factura intactas después de otro `guardar`, después de `reintentar` y con `intentos` distinto mientras sigue `PENDIENTE`. El doble en memoria exige también `intentos`.
6. **«No aplica» en la factura.** `VistaFactura` muestra siempre «Estado DIAN» con la etiqueta de `estadosTransmision.ts`; el CUFE solo si existe.
7. **Frontend de transmisiones.** Las claves de los mensajes usan índice y texto; «Reintentar» queda deshabilitado mientras su petición está en curso; un doble clic manda una sola.
8. **Entrega al menos una vez.** Decisión de diseño en las Notes del plan.

### Rupturas de estas correcciones

Hechas aquí con unitarias, e2e y Vitest (copia fuera del proyecto, alteración, prueba, restauración y comparación del SHA-256).

| Cambio y prueba que lo detectó | SHA-256 original | SHA-256 alterado | SHA-256 restaurado |
|---|---|---|---|
| `transmitir-factura-electronica.service.ts`: relanzar el error del proveedor (`throw error`). Falló la unitaria «Un error inesperado del proveedor suma un reintento y termina FALLIDA en el sexto envío». | `50817CACB242F346B672AF24F8CB8F4AA6B243B35B66760475EB1B5FBB83F7BB` | `492038E1E6C8300C3F38C50AE01BFB482B5FE535191D4536A547B78C19032D65` | `50817CACB242F346B672AF24F8CB8F4AA6B243B35B66760475EB1B5FBB83F7BB` |
| El mismo cambio. Falló la e2e «Un error inesperado del proveedor suma un reintento por envío y tras seis envíos queda FALLIDA». | `50817CACB242F346B672AF24F8CB8F4AA6B243B35B66760475EB1B5FBB83F7BB` | `492038E1E6C8300C3F38C50AE01BFB482B5FE535191D4536A547B78C19032D65` | `50817CACB242F346B672AF24F8CB8F4AA6B243B35B66760475EB1B5FBB83F7BB` |
| `facturar-cuenta.service.ts`: `estadoDian: 'NO_APLICA'` fijo en la respuesta de emitir. Falló la e2e «POST /api/facturas responde el estado DIAN real…». | `BD47FFCA11DDB8CFE3DB3D59B8FCE1E0642E62460974C273D2C7E33FA344837E` | `D02F99AF32099EA818315DA342DE6D950CC5A77C3BE3CF47D0F6776E9ABE9C32` | `BD47FFCA11DDB8CFE3DB3D59B8FCE1E0642E62460974C273D2C7E33FA344837E` |
| `VistaFactura.tsx`: «Estado DIAN» solo con CUFE. Falló una prueba de `Transmisiones.test.tsx`. | `5E6BE7D67BD1AA2DAD97E5921B0C2C28F589D335D151C6BDEBD52584AF53F984` | `C357775081F3F2B0A634C4C3771B7A9180FD1D788D03216497D3F507991F7B65` | `5E6BE7D67BD1AA2DAD97E5921B0C2C28F589D335D151C6BDEBD52584AF53F984` |
| `TransmisionesPage.tsx`: se quitó `disabled` del botón «Reintentar». Falló la prueba del doble clic. | `409151A95C7DEC4C5A89FB865C8B0BDC7BFFAE73078249B86A5956575880B0B4` | `222B6731C4CD4583F45F1B87F82B9E6C7CA66F3CB48EEF56E973D51675F18866` | `409151A95C7DEC4C5A89FB865C8B0BDC7BFFAE73078249B86A5956575880B0B4` |

### Rupturas para el orquestador con PostgreSQL

Aplicar por separado, guardar el SHA-256 alterado, restaurar los bytes originales y volver a correr en verde `npx jest --runInBand --runTestsByPath test/integration/facturas/transmitir-factura-electronica.repository.spec.ts`.

1. En `prisma-transmision-documento.repository.ts`, quitar `FOR UPDATE SKIP LOCKED` de `reclamar` (dejar `FOR UPDATE`). Debe fallar «Filas bloqueadas»: `reclamar()` espera a la transacción abierta y pasa el límite de 2 s.
2. En `guardar` del mismo archivo, quitar `AND estado = 'PENDIENTE' AND intentos = <reclamados>` del `WHERE`. Deben fallar las tres pruebas de la guarda de `guardar`.

Resultado del orquestador, 16-dic-2026: sin `SKIP LOCKED` falla «Filas bloqueadas» y sin la guarda de `guardar` fallan sus 3 pruebas; restaurado y en verde (T028 del plan). El 17-dic-2026 la integración pasa completa con `pruebas-reales.ps1` (17 de 17; facturación 146 de 146).
