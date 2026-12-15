<!-- Feature M3-001 -->
# Casos de prueba de Impuestos y facturación

**Fecha** 14 de diciembre de 2026 · **Estado** Correcciones verificadas con 313 pruebas de Jest y 95 e2e. El orquestador verificó el 14-dic-2026 la integración con PostgreSQL 16 (M3: 30 de 30; esta suite: 9 de 9) y la pantalla con Vitest (46 de 46).

**Identificador** TC-001-configurar-impuestos-y-facturacion · **Producto** Animals Prototype, Facturación y Caja · **Autor** Codex · **Responsable de revisión** Orquestación · **Prioridad** P1

## Objetivos y referencias

Verificar la configuración por clínica, la aplicación de la tarifa en la fecha de emisión y la numeración autorizada. Las pruebas de HTTP recorren la aplicación NestJS completa con accesos a datos en memoria y tokens firmados.

- [Especificación funcional](../1-functional/configurar_impuestos_y_facturacion.md)
- [Plan técnico](../2-technical/plan.md)
- [Implementación](../3-implementation/implementacion.md)

## Prerrequisitos y entorno

Cada escenario HTTP usa una clínica independiente, con administrador y, cuando corresponde, cajero sin sede activa. El reloj parte del 31 de diciembre de 2026 a las 23:30 en Bogotá, cuando en UTC ya es 1 de enero. PostgreSQL requiere `TEST_DATABASE_URL`, las migraciones aplicadas y conexiones suficientes para dos transacciones abiertas al mismo tiempo. La prueba de pantalla usa una sesión en memoria y respuestas HTTP simuladas.

## Flujos funcionales y casos límite

| Caso | Acción y datos | Resultado esperado | Prueba y resultado |
|---|---|---|---|
| US1.1 Emisor | Crear con NIT 800197268-4. Consultar, editar con versión y configurar numeración. | Datos visibles, versión 2 tras editar, 409 para versiones omitidas o desactualizadas, clínica lista con numeración y tarifas. | E2E «Emisor», pasa. |
| US1.2 NIT inválido | Enviar dígito 5 para el NIT 800197268 o intentar registrar 000000000000001-8. | 400 `NIT_INVALIDO` con el mensaje de la spec. | E2E «NIT inválido» y unitaria «rechaza la forma 000000000000001-8», pasan. |
| US1.3 Numeración | Registrar resolución 18764000001 con prefijo FE y rango 1 a 5000. Pedir dos números. | Activa, inicialmente sin uso y luego números FE-1 y FE-2. | E2E «Numeración», pasa. |
| US1.4 Nueva numeración | Registrar otra resolución de factura y consultar ambas junto con una de nota crédito. | Solo la nueva numeración de factura activa. Nota crédito conserva la suya. | E2E «Nueva numeración», pasa. |
| US2.1 Siembra | Leer impuestos como cajero y editar General como administrador. | General 19.00 y Reducida 5.00 desde hoy. El alta en la misma fecha sustituye el porcentaje. | E2E «Siembra», pasa. |
| US2.2 Cambio programado | Programar General 20.00 desde el 1 de enero y consultar ambos días. | 19.00 el 31 de diciembre, 20.00 desde el 1 de enero. El listado oculta la tarifa reemplazada. | E2E «Cambio programado», pasa. |
| US2.3 No responsable | Configurar el emisor sin responsabilidad de IVA y consultar las cuatro categorías. | 0 % en las cuatro categorías. | E2E «No responsable», pasa. |
| EC-001 Exento y excluido | Intentar registrar ambos y consultar el porcentaje con emisor responsable de IVA. | Alta rechazada, liquidación al 0 % y categorías ausentes del listado. | E2E «EXENTO siempre vale cero» y «EXCLUIDO siempre vale cero», pasan. |
| EC-002 Vigencia pasada | Programar tarifa para el día anterior y para hoy. | Ayer devuelve 400 `VIGENCIA_INVALIDA`. Hoy devuelve 201. | E2E «Vigencia pasada», pasa. |
| EC-003 Facturas emitidas | Programar otra fecha y releer el porcentaje histórico. | Se conserva la fila anterior. La factura deberá guardar el porcentaje usado al emitir. | E2E «Cambio programado», pasa para las tarifas. Congelamiento en factura pendiente de M3-010. |
| FR-006 Auditoría | Cambiar la tarifa del mismo día con otro usuario y medir la hora en PostgreSQL antes y después de las escrituras. | Conserva autor y hora de creación. Registra al nuevo autor y la hora de cambio de la base. | Integración «Auditoría», pasa con PostgreSQL. |
| SC-001 Configuración lista | Probar sin emisor, sin numeración activa, sin una tarifa, con rango agotado o con facturación electrónica sin clave técnica en la numeración activa. | La comprobación devuelve `CONFIGURACION_FISCAL_INCOMPLETA`. | Unitarias «SC-001», pasan. Emisión pendiente de M3-010. |
| Transacción de tarifas | Consultar `porcentaje` y `verificarPuedeFacturar` con y sin transacción del llamador. | Los accesos usan la manija correspondiente. `porcentaje` siembra las tarifas ausentes. | Unitarias «porcentaje y verificarPuedeFacturar usan transacción», pasan. |
| FR-001 Validación de emisor | Enviar `version` 1.5, razón social de espacios o cuerpo vacío. | 400 `DATOS_INVALIDOS` con el campo correspondiente en `detalles`. | E2e «Emisor rechaza», pasan. |
| FR-004 Forma de la numeración | Probar prefijo en minúsculas o de cinco letras, rango desde cero o invertido, vigencia invertida y nota crédito vencida. | 400 `RESOLUCION_INVALIDA`. La vigencia invertida detalla `vigenteHasta`. | E2e «Numeración rechaza», pasan. |
| FR-004 Número de resolución y clave | Probar resolución no numérica, vacía o de más de 20 dígitos, y clave vacía, de más de 200 caracteres o con espacios en los extremos. Probar también los extremos válidos. | 400 `DATOS_INVALIDOS` con el campo correspondiente. Los límites válidos devuelven 201. | E2e «Numeración devuelve DATOS_INVALIDOS» y «Numeración acepta el límite», pasan. |
| FR-004 Vigencia futura | En el límite entre días de Bogotá y UTC, registrar factura y nota crédito con inicio del día siguiente local. | 400 `RESOLUCION_INVALIDA` y se conserva la numeración activa. | E2e «Vigencia futura», pasan. La unitaria «Nota crédito admite límites» verifica una fecha opcional. |
| SC-002 Rangos solapados | Registrar un rango que comparte el extremo con una numeración inactiva de otro tipo. Intentar también dos altas simultáneas de distintos tipos con solapamiento. | Se rechaza el solapamiento y se acepta el rango adyacente. En la carrera se recibe un 201 y un 400 `RESOLUCION_INVALIDA`. | Unitaria «SC-002: rechaza rangos», pasa. Integración «SC-002: dos altas simultáneas», pasa con PostgreSQL. |
| NFR-001 y SC-002 | Lanzar 20 transacciones, revertir una emisión y comprobar que una lectura espere el bloqueo de fila. | Se recibe la secuencia 1 a 20 sin saltos y el número revertido se puede reutilizar. | Integración «NFR-001» y «FOR UPDATE», pasan con PostgreSQL. Al quitar el `FOR UPDATE` fallan las dos. |
| Concurrencia y aislamiento | Crear emisor, registrar numeraciones y sembrar tarifas desde peticiones simultáneas. Leer y escribir en dos clínicas. | Un emisor, una numeración activa por tipo, dos tarifas iniciales y aislamiento en todas las operaciones. | Integración «Emisor simultáneo», «Altas simultáneas», «Siembra simultánea» y «Acceso a datos y aislamiento», pasan con PostgreSQL. |
| Reintentos del bloqueo | Simular que la numeración activa se reemplaza en tres consultas sucesivas. | El servicio deja de buscar y devuelve `SIN_RESOLUCION_VIGENTE`. | Unitaria «bloquearActiva devuelve SIN_RESOLUCION_VIGENTE», pasa. |
| Pantalla | Abrir sin emisor, probar otro 404, editar en conflicto, recibir detalles de campo en los tres formularios, registrar nota crédito y abrir como cajero. | El 404 tipado abre el estado vacío y otro 404 muestra el error de carga. La edición recarga tras conflicto y los detalles se asocian a sus campos. | `ConfigurarImpuestosYFacturacionPage.test.tsx`, pasa en Vitest. |
| Retorno tras canje SSO | Recordar `/configuracion/facturacion?origen=prueba` y canjear `?codigo` en `/acceso`. | El navegador conserva la ruta de facturación y su parámetro. | `App.test.tsx`, «con ?codigo canjea», pasa en Vitest. |

## Rupturas de la vuelta 1

| Cambio temporal | Resultado |
|---|---|
| Omitir la comprobación de solapamiento, la exigencia de clave técnica, el rechazo del cero inicial o el de vigencia futura. | Fallaron, respectivamente, 1, 1, 1 y 2 pruebas. Se verificó la restauración de cada archivo por SHA-256. |
| Alterar por separado las validaciones de numeración y emisor de la vuelta 1. | Los diez casos e2e dirigidos fallaron al alterar su validación. Tras restaurarlas pasaron los casos de la feature. |
| Omitir el paso de detalles a `Campo` en los formularios. | El orquestador la corrió en Vitest: fallaron los tres casos «DATOS_INVALIDOS … marca el campo indicado», y el archivo quedó restaurado. El procedimiento y las huellas están en [la documentación de implementación](../3-implementation/implementacion.md#rupturas-controladas). |

**Severidad crítica** Emisión duplicada, salto de número por reversión o fuga entre clínicas. **Severidad mayor** Bloqueo de un flujo válido, liquidación errónea del IVA o edición perdida por conflicto de versión. **Severidad menor** Problema de presentación que permite concluir la operación.
