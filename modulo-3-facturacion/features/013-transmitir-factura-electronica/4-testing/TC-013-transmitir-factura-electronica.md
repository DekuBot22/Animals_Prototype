<!-- Feature M3-013 -->
# Casos de prueba de «Transmitir factura electrónica»

**TC-013-transmitir-factura-electronica** · 15 de diciembre de 2026 · Animals Prototype, Facturación y Caja 0.1.0 · Autor Claude (constructor de respaldo) · Revisión de Orquestación · P1.

**Estado: aprobado en memoria; pendiente la integración con PostgreSQL y Mailpit.** Con las correcciones de M3-014, en M3 pasaron Jest 948 de 1091 (143 omitidas, las de PostgreSQL y RabbitMQ), 335 de 335 e2e y Vitest 134 de 134. De M3-013: 22 unitarias, 13 e2e y 11 de Vitest. La integración con PostgreSQL y Mailpit está escrita y no se corrió aquí.

## Objetivo y referencias

Comprobar que cada factura emitida con la facturación electrónica activa queda con su transmisión, que el proceso la envía una sola vez al proveedor con reintentos, que el administrador reintenta las fallidas y que la emisión nunca espera al proveedor. Ver [especificación](../1-functional/transmitir_factura_electronica.md), [plan](../2-technical/plan.md) e [implementación y rupturas](../3-implementation/implementacion.md).

## Prerrequisitos y entorno

Las pruebas unitarias y e2e usan el doble en memoria del acceso a datos (`test/support/transmisiones.ts`, con reversión real de la transacción), el reloj de la prueba (`ahora`) y un proveedor de prueba que envuelve a `SimuladorProveedorFe` (sufijos `000` para rechazar y `999` para no responder). El proceso se llama directamente con `procesar()`; el cron está apagado (`TRANSMISION_FE_ACTIVA=false` en `jest-env.ts` y `e2e-env.ts`). Resultados locales: [unitarias](../../../test/unit/facturas/transmitir-factura-electronica.service.spec.ts), [e2e](../../../test/e2e/transmitir-factura-electronica.e2e-spec.ts) y [Vitest](../../../frontend/src/pages/facturas/Transmisiones.test.tsx).

La integración necesita la migración `20261223000000_transmitir_factura_electronica` aplicada, `TEST_DATABASE_URL` y, para el correo real, `TEST_SMTP_URL` y Mailpit (`TEST_MAILPIT_URL`, por defecto `http://localhost:8025`). La corre el orquestador con `_orquestacion/pruebas-reales.ps1 -Modulos facturacion`: [integración](../../../test/integration/facturas/transmitir-factura-electronica.repository.spec.ts). Cada prueba crea sus clínicas con `randomUUID()` y las borra al terminar.

## Flujos de aceptación

| Caso y prueba | Pasos y datos | Resultado esperado | Resultado observado |
|---|---|---|---|
| US1.1 Aceptada (e2e «Aceptada») | Facturación activa, ambiente de pruebas. Emitir una factura, consultar, ejecutar el proceso. | Antes del proceso: `PENDIENTE` con CUFE de 96 caracteres hexadecimales. Después: `ACEPTADA`, mismo CUFE, `proximoIntentoEn` nulo, factura con `estadoDian` y `cufe`, y correo al adquiriente. | Pasa en memoria. Con PostgreSQL y Mailpit: pendiente. |
| US1.2 Rechazada (e2e «Rechazada») | Documento del adquiriente `123000`. Emitir y procesar. | `RECHAZADA` con el mensaje «Documento del adquiriente no válido», sin correo; reintentar da 409. | Pasa en memoria. Con PostgreSQL: pendiente. |
| US1.3 Sin conexión (e2e «Sin conexión») | Proveedor sin respuesta. Procesar con el reloj en cada vencimiento. | Esperas de 1, 2, 4, 8 y 16 minutos (nada se envía un milisegundo antes), sexto envío `FALLIDA` con 5 reintentos, factura `FALLIDA`, y un séptimo proceso no envía. 6 envíos en total. | Pasa en memoria. Con PostgreSQL: pendiente (la espera se mide con `now()` de la base). |
| US1.4 Inactiva (e2e «Inactiva») | Facturación inactiva. Emitir. | Sin transmisión; `GET .../transmision` devuelve `NO_APLICA`, sin CUFE, y la factura `estadoDian: NO_APLICA`; el panel queda vacío. | Pasa en memoria. Con PostgreSQL: pendiente (`estado_dian` nulo, sin filas). |
| US2.1 Reintento (e2e «Reintento») | Agotar los reintentos, reintentar como administrador. | 202; `PENDIENTE`, `intentos = 0`, mensajes vacíos y vencimiento inmediato; un segundo reintento da 409; el proceso la deja `ACEPTADA`. | Pasa en memoria. Con PostgreSQL: pendiente. |
| US2.2 No permitido (e2e «No permitido») | Reintentar una `ACEPTADA`. | 409 `TRANSMISION_NO_PERMITIDA` con el mensaje «El documento no tiene una transmisión fallida que reintentar.» | Pasa en memoria. |

## Límites, controles y errores

| Prueba | Acción y expectativa | Resultado |
|---|---|---|
| T015 y T025, CUFE (unitarias) | Ejemplo del anexo técnico (número `323200000129`, 2019-01-16 10:53:10-05:00, 1500000.00, IVA 285000.00, total 1785000.00, NIT `700085371`, adquiriente `800199436`, clave `693ff6f2…d9ded0311471`, producción). Además un CUFE propio en `PRUEBAS`, con recargo, hora local de Bogotá y la clave sin revelar en el contenido. | Pasan. El resultado del anexo es `8bb918b1…30bcd4c3c3f156c506ed5908f9276f5bd9b4` y el propio `b70b5a4a…2f2cc371`, recalculados fuera del código con Node. |
| T016, efecto de emisión (unitarias) | Activa con clave, inactiva, activa sin clave técnica y `NOTA_CREDITO`, activa e inactiva. | Crea la transmisión con el contenido y el CUFE; no hace nada; lanza 409 `CONFIGURACION_FISCAL_INCOMPLETA` sin crear; con `NOTA_CREDITO` (M3-014) calcula el CUDE y crea la transmisión de la nota, y con la facturación inactiva no hace nada. Pasan. |
| T017, proceso (unitarias) | Seis llamadas seguidas con falla de comunicación; tiempo límite del proveedor a los 10 s (reloj simulado); orden proveedor, guardado, confirmación y correo. | Estados y esperas de cada llamada correctos; a los 9999 ms no se guarda nada y a los 10000 ms sí; el correo sale después de confirmar. Pasan. |
| Correo (unitarias) | Correo después de confirmar, sin dirección del adquiriente, falla SMTP, otra instancia ya confirmó, texto y HTML con caracteres escapados. | Sin dirección o con otra instancia: no se envía. Falla SMTP: una advertencia y sigue `ACEPTADA`. El HTML escapa `<` y `>`. Pasan. |
| T018 y T024, simulador (unitaria) | Sufijos por defecto y configurables; `1000` rechaza, `1999` y `124` no responden. | Pasa. |
| NFR-002, texto del reclamo (unitaria) | SQL del reclamo con `sql-falso`. | Una sola sentencia con el plazo de 5 minutos, el filtro `estado = 'PENDIENTE'`, `LIMIT 50` y `FOR UPDATE SKIP LOCKED`. Pasa. |
| T022, SQL del reintento (unitaria) | Reintento con `sql-falso`. | `WHERE clinica_id = ... AND id = ... AND estado = 'FALLIDA'`, con la clínica como parámetro. Pasa. |
| Configuración (unitaria) | `SMTP_URL` y `TRANSMISION_FE_ACTIVA` por defecto, `false`, `http://correo` y `sí`. | Valores por defecto correctos; los inválidos lanzan el error de entorno. Pasa. |
| NFR-001 (e2e) | Emitir y comprobar el proveedor de prueba. | El proveedor no se llamó. Pasa en memoria; en la integración, la factura emitida deja el proveedor sin llamadas hasta `procesar()`. |
| Roles, identificadores y aislamiento (e2e) | `VETERINARIO` en la consulta, `CAJERO` en el panel y en el reintento, otra clínica, id inválido y desconocido. | 403 por rol; el panel de la otra clínica vacío; consulta con id inválido o desconocido da 404 `FACTURA_NO_ENCONTRADA`; reintento con esos ids da 409 `TRANSMISION_NO_PERMITIDA`. Pasa. |
| Panel (e2e) | Estado, días locales `desde` y `hasta`, orden, páginas y valores inválidos. | Orden por creación descendente; `desde=hasta=2026-12-31` incluye la factura de ese día local; fechas imposibles, estado desconocido, página 0 y tamaño 101 dan 400 `DATOS_INVALIDOS`. Pasa. |
| Venta de mostrador (e2e) | Venta con la facturación activa. | La factura de la venta queda con su transmisión `PENDIENTE`. Pasa. |
| T026, OpenAPI (e2e) | `/docs-json` de los tres endpoints. | Roles en la descripción, errores y cabecera `X-Correlacion-Id`. Pasa. |
| T019, componente (Vitest) | Factura `ACEPTADA` y factura con `NO_APLICA`. | Muestra estado, CUFE, reintentos y mensajes; con `NO_APLICA` el componente ni aparece ni consulta la transmisión, y la hoja muestra «Estado DIAN: No aplica». Pasan. |
| FR-005, panel (Vitest) | Lista, filtros `Estado`, `Desde` y `Hasta`, sin cabecera de sede; reintento de una `FALLIDA` con recarga; error 409; rol y menú. | Pasan los cinco casos: el reintento recarga la lista (2 llamadas), el 409 muestra el mensaje del servicio y el cajero no ve ni abre la pantalla. |

## Correcciones de la auditoría (hechas con M3-014)

| Prueba | Acción y expectativa | Resultado |
|---|---|---|
| Error inesperado del proveedor (unitaria y e2e) | El proveedor lanza `new Error(...)`. | Suma un reintento con aviso sin datos del adquiriente: `PENDIENTE` con `intentos = 1` y `FALLIDA` tras seis envíos. Pasan; relanzar el error las rompe. |
| `estadoDian` en `POST /api/facturas` (e2e) | Emitir con la facturación activa y con la inactiva. | `PENDIENTE` y `NO_APLICA`; las de M3-010 siguen dando `NO_APLICA`. Pasa; fijar `NO_APLICA` la rompe. |
| Doble en memoria de `guardar` | Un `guardar` con `intentos` distinto. | No escribe, como el SQL. Pasan. |
| «No aplica» en la hoja (Vitest) | Factura con `NO_APLICA` y con `ACEPTADA`. | «Estado DIAN: No aplica» y «Estado DIAN: Aceptada», nunca el código crudo. Pasan. |
| Doble clic en «Reintentar» (Vitest) | Dos clics seguidos. | Una sola petición. Pasa; quitar `disabled` la rompe. |

Con PostgreSQL pasan «Filas bloqueadas» (`SKIP LOCKED`) y las tres de la guarda de `guardar`. Las rupturas, que el orquestador corrió el 16-dic-2026, están en [la implementación](../3-implementation/implementacion.md#rupturas-para-el-orquestador-con-postgresql).

## Pendiente con PostgreSQL y Mailpit (integración)

Escritos en `test/integration/facturas/transmitir-factura-electronica.repository.spec.ts`. El orquestador los corrió con `pruebas-reales.ps1` el 17-dic-2026 y pasan los 17 (facturación 146 de 146).

| Prueba | Qué comprueba |
|---|---|
| Aceptada | La emisión deja la transmisión `PENDIENTE` con el CUFE en la factura, el proceso la acepta y el correo llega a Mailpit (asunto, remitente, destinatario, texto y HTML con el CUFE). |
| Inactiva, Rechazada, Sin conexión, Reintento | Los mismos escenarios contra la base: esperas medidas con `now()`, `estado_dian` de la factura y respuesta en `jsonb`. |
| SC-001 | Seis emisiones simultáneas: todas las facturas tienen su transmisión con el mismo CUFE. |
| Efecto fallido | Sin clave técnica: 409, ni factura ni transmisión, cargo `PENDIENTE` y consecutivo sin avanzar; con la clave se emite `FE-1`. |
| Restricciones | La base rechaza duplicados, estados e intentos inválidos y `ACEPTADA` sin fecha. |
| Panel | Filtros por estado y día local (cambio de día entre UTC y Bogotá), orden y páginas. |
| Aislamiento | Otra clínica no ve ni reintenta las transmisiones ajenas; el proceso refleja cada una en su clínica. |
| NFR-002 y SC-002 | Dos reclamos simultáneos reciben lotes de 50 distintos; dos procesos simultáneos con un proveedor que cuenta las llamadas envían cada una de 100 transmisiones una sola vez; una fila reclamada vuelve a intentarse al vencer el plazo de 5 minutos. |

## Severidad

**Crítica**: mezcla de clínicas, una transmisión enviada dos veces, una factura emitida sin transmisión con la facturación activa, o un envío dentro de la transacción de la emisión. **Mayor**: reintentos o esperas incorrectos, reintento de una transmisión que no está `FALLIDA`, correo antes de confirmar o correo que revierte el estado. Al informar una falla, anotar la prueba, la transmisión y su estado.
