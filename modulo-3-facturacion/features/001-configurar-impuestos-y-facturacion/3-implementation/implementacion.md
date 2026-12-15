<!-- Feature M3-001 -->
# Implementación de Impuestos y facturación

[Especificación funcional](../1-functional/configurar_impuestos_y_facturacion.md) · [Plan técnico](../2-technical/plan.md) · [Casos de prueba](../4-testing/TC-001-configurar-impuestos-y-facturacion.md)

## Archivos por capa

| Capa | Rutas en Facturación | Cobertura |
|---|---|---|
| Dominio | `src/domain/model/configuracion/{configuracion-fiscal,nit,tarifa-impuesto,numeracion}.ts`, errores propios en `src/domain/errors/` | FR-001 a FR-005. Módulo 11, campos del emisor, categoría, decimales, rangos y vigencias. |
| Puertos | `src/domain/ports/{in,out}/configuracion/`, `src/domain/ports/out/reloj.port.ts` | Entrada administrativa, acceso a las tres tablas y reloj común de M3. Las escrituras usan el puerto de transacción de la base. |
| Aplicación | `src/application/services/configuracion/{configurar-impuestos-y-facturacion,tarifas-impuesto,numeracion}.service.ts`, `contexto-fiscal.ts` en la misma carpeta | FR-001 a FR-006 y SC-001. Control de versiones, vigencias locales, siembra, reemplazo y siguiente número. |
| HTTP y configuración | `src/infrastructure/adapters/in/http/configuracion/`, `src/infrastructure/config/configuracion.module.ts` | Seis operaciones con roles, ejemplos OpenAPI y el filtro común. |
| Persistencia | `src/infrastructure/adapters/out/persistence/configuracion/`, `prisma/schema.prisma`, `prisma/migrations/20261214000000_configurar_impuestos_y_facturacion/migration.sql` | FR-006 y NFR-001. Auditoría, aislamiento por clínica, escrituras atómicas, índice único parcial y bloqueo de la numeración activa. |
| Pantalla | `frontend/src/api/configuracion-fiscal.ts`, `frontend/src/pages/configuracion/ConfigurarImpuestosYFacturacionPage.tsx`, `frontend/src/{App.tsx,lib/roles.ts}` | Administración de emisor, tarifas y numeraciones con estados de carga, vacío, error, campos marcados y recarga ante conflicto. |
| Pruebas | `test/{unit/configuracion,e2e,integration/configuracion}/configurar-impuestos-y-facturacion.*ts`, `test/support/configuracion-fiscal.ts`, `test/architecture/marca-y-aislamiento.spec.ts`, `frontend/src/App.test.tsx`, `frontend/src/pages/configuracion/ConfigurarImpuestosYFacturacionPage.test.tsx` | Dominio, casos de uso, HTTP, integración, marcas de M3, retorno SSO y pantalla. |

## Recorrido

1. El emisor se crea con versión 1 y requiere un NIT cuyo primer dígito sea distinto de cero. La inserción omite duplicados y traduce la creación concurrente a un conflicto de versión. La edición filtra por clínica y versión en la misma instrucción que incrementa la versión.
2. Las operaciones de tarifas siembran las categorías ausentes con la fecha local y el usuario de la petición. El primer uso se serializa por clínica, con una inserción que tolera conflictos. El alta en la misma fecha usa una escritura atómica que conserva la auditoría de creación. El listado ofrece la última tarifa efectiva de cada categoría y las futuras.
3. El número de resolución admite de 1 a 20 dígitos y una clave técnica informada admite de 1 a 200 caracteres sin espacios en los extremos. Se exige que cualquier inicio de vigencia sea hoy o anterior según la zona de la clínica. El alta bloquea escrituras por clínica y busca rangos del mismo prefijo que se solapen en cualquiera de sus extremos, con independencia del tipo y estado. Si la comprobación pasa, reemplaza y audita la numeración activa del tipo en la misma transacción.
4. Para emitir, `TarifasImpuestoService.verificarPuedeFacturar(clinicaId, tx?)` comprueba el emisor, las tarifas y la numeración activa de Factura vigente con disponibilidad. Si la facturación electrónica está activa, exige clave técnica en esa numeración. `porcentaje(clinicaId, categoria, fechaLocal, tx?)` siembra las tarifas al primer uso y devuelve un Decimal. Ambos métodos usan la transacción del llamador si está disponible. `NumeracionService.siguiente(clinicaId, tipoDocumento, fechaLocal, tx)` bloquea la fila activa, valida vigencia y rango y actualiza el último número en la transacción de emisión. Si la fila cambió mientras esperaba, tiene hasta tres intentos de obtener la activa. Al agotarlos devuelve `SIN_RESOLUCION_VIGENTE`. El resultado contiene resolución, prefijo y número para componer FE-1.
5. La pantalla lee cada sección de forma independiente. El emisor muestra el formulario vacío solo con `CONFIGURACION_FISCAL_NO_ENCONTRADA` y recarga ante conflicto de versión. Cada formulario pasa los detalles de `DATOS_INVALIDOS` al `Campo` correspondiente. Los controles de vigencia usan el día local y las fechas guardadas se muestran como días de calendario.
6. PostgreSQL fija la hora de auditoría mediante `now()`. El adaptador escribe el valor directamente en el SQL de tarifas. Las escrituras hechas con Prisma toman la marca de tiempo con `SELECT now()` en la misma transacción.

## Sustituciones de pruebas para M3-010

| Tarea | Verificación local | Cobertura pendiente |
|---|---|---|
| T010 | El servicio devuelve FE y 1, luego FE y 2. | Emisión y persistencia de la factura en M3-010. |
| T022 | El reloj fijo permite comprobar 19 % el 31 de diciembre y 20 % el 1 de enero. | Liquidación y congelamiento en M3-010. |
| T023 | El servicio devuelve cero para las cuatro categorías con un emisor no responsable. | Emisión con la liquidación en M3-010. |
| T029 | Una vigencia nueva conserva las filas de tarifas anteriores. La lectura histórica sigue devolviendo 19 %. | Inmutabilidad del porcentaje de una factura emitida en M3-010. |

## Decisiones de implementación

- **Decisión de implementación (por confirmar).** `RelojPort` y `RELOJ_PORT` son comunes a M3 y siguen el contrato de M4. La prueba de marcas adopta el patrón de M2, adaptado a M3.
- **Por confirmar.** El PUT devuelve el emisor con su versión y el POST de impuestos devuelve la tarifa guardada. El 404 usa `CONFIGURACION_FISCAL_NO_ENCONTRADA`.
- **Por confirmar.** Límites de longitud del emisor de 200 para razón social, 250 para dirección, 100 para ciudad, 40 para teléfono y 254 para correo.
- **Decisión de implementación (por confirmar).** Los extremos de dos rangos del mismo prefijo se comparan de forma inclusiva. El orden de fechas invertido identifica `vigenteHasta` en `detalles` de `RESOLUCION_INVALIDA` y conserva el código y mensaje del plan.
- **Decisión de implementación (por confirmar).** Se mantienen las escrituras tipadas de Prisma y se obtiene su marca de tiempo de PostgreSQL dentro de la transacción. El reloj del módulo se usa para fechas de negocio.
- Las demás decisiones, incluida la vigencia opcional de nota crédito, están registradas en el plan. La feature usa los contratos locales de M3 y las categorías de impuesto de la plataforma.

## Cómo probar

En el backend, generar el cliente Prisma y ejecutar `npm run typecheck`, `npm run lint`, `npx --no-install prettier --check "src/**/*.ts" "test/**/*.ts"`, `npx prisma validate` con una URL ficticia, `npx jest --runInBand`, `npx jest --config ./test/jest-e2e.json --runInBand` y `npm run build`. En esta vuelta pasaron 313 pruebas de Jest (31 omitidas) y 95 e2e. Para integración, aplicar las migraciones a una base de pruebas y ejecutar `npx jest --runInBand test/integration/configuracion` con `TEST_DATABASE_URL`. Los hooks de apertura y cierre tienen 60 s explícitos. La referencia a la aplicación se guarda antes de arrancarla para que `afterAll` pueda cerrarla después de un arranque fallido. El caso de bloqueo usa dos conexiones.

En `frontend/`, ejecutar `npx --no-install tsc -p tsconfig.json --noEmit` y `npx --no-install prettier --check "src/**/*.{ts,tsx}"`. El orquestador corrió el build de Vite y Vitest el 14-dic-2026: 46 de 46. También corrió la integración con PostgreSQL 16: 30 de 30 en M3, 9 de 9 en esta suite, sin colgarse.

## Rupturas controladas

Cada ruptura ejecutada dejó el archivo con sus bytes originales. Las dos rupturas de la entrega anterior reservadas a Orquestación se comprobaron antes de esta vuelta.

| Regla | Cambio temporal | Resultado |
|---|---|---|
| Dígito de verificación | En `nit.ts` devolver el residuo directamente como dígito esperado. | Cinco casos válidos de la unitaria fallaron con `NIT_INVALIDO`. |
| Desactivación | En `configurar-impuestos-y-facturacion.service.ts` comentar la llamada a `numeraciones.desactivar`. | E2E «Nueva numeración» encontró la resolución anterior todavía activa. |
| Responsabilidad de IVA | En `tarifas-impuesto.service.ts` retirar `!emisor.responsableIva \|\|` de la condición. | E2E «No responsable» encontró un porcentaje distinto de cero. |
| Vigencia previa a hoy | En `tarifa-impuesto.ts` omitir la condición `vigenteDesde < hoy`. | E2E «Vigencia pasada» recibió 201 donde esperaba 400. |
| Bloqueo de fila | En `prisma-resolucion-numeracion.repository.ts` reemplazar `FOR UPDATE` por `/* bloqueo omitido */`. | En la entrega anterior, y de nuevo en la vuelta 1, el orquestador confirmó con PostgreSQL los fallos en «veinte transacciones» y «FOR UPDATE». |
| Recarga de pantalla | En `ConfigurarImpuestosYFacturacionPage.tsx` reemplazar `error.esConflictoDeVersion` por `error.codigoError === 'OTRO_ERROR'`. | En la entrega anterior, Orquestación confirmó un fallo en Vitest. |
| Rangos solapados | Quitar la comprobación de `existeRangoSolapado` en `configurar-impuestos-y-facturacion.service.ts`. | Falló la unitaria «SC-002: rechaza rangos» al aceptar un alta solapada. |
| Clave técnica al verificar emisión | Quitar la comprobación de clave técnica en `tarifas-impuesto.service.ts`. | Falló la unitaria «SC-001: al activar facturación electrónica» al habilitar la facturación sin clave. |
| NIT con cero inicial | Restaurar el patrón anterior en `nit.ts`. | Falló la unitaria «rechaza la forma 000000000000001-8» al aceptar ese NIT. |
| Vigencia futura | Quitar la comparación de `vigenteDesde` con `hoy` en `numeracion.ts`. | Fallaron los dos casos e2e «Vigencia futura» al recibir 201 en lugar de 400. |
| Campos marcados | En `useEnvio`, reemplazar `erroresPorCampo(error)` por `{}` y retirar su importación. Desde `frontend/`, ejecutar `npm test -- ConfigurarImpuestosYFacturacionPage -t "DATOS_INVALIDOS"`. | El orquestador la corrió en Vitest el 14-dic-2026: fallaron los tres casos «DATOS_INVALIDOS … marca el campo indicado». |
| Candado de altas (orquestador) | En `configurar-impuestos-y-facturacion.service.ts` quitar `bloquearAltas` y, en una segunda ruptura, llamarlo después de `existeRangoSolapado`. Integración con PostgreSQL, tres corridas de cada una. | Sin el candado fallan «Altas simultáneas» y «SC-002: dos altas simultáneas» en las tres corridas. Con el candado después de la comprobación falla «SC-002: dos altas simultáneas» en las tres corridas. |

| Regla | SHA-256 original | SHA-256 alterado | SHA-256 restaurado |
|---|---|---|---|
| Dígito de verificación | `89946533AFB6ADB218CF5C5332AE6AA30D23B4AAC94F66C134136623D1B7A201` | `91F0FF3ABF4220D451693F2DB4BCB9E329545F018802A34287631A17282BD1B3` | `89946533AFB6ADB218CF5C5332AE6AA30D23B4AAC94F66C134136623D1B7A201` |
| Desactivación | `BBE49EF3BA9884494CAF26A59D1214115E09B8955AE5A404636D3647D999BAB4` | `B5FC091E65064CE73F37C8FFC1B02DD8AEC659205EF8E167257BA6D3811D79E2` | `BBE49EF3BA9884494CAF26A59D1214115E09B8955AE5A404636D3647D999BAB4` |
| Responsabilidad de IVA | `7E1F5A4222CC2F67CE9323B3CA8863F1B643311C612C24D041C41D8780C8EEB2` | `12D8FC0A91B73967354C4E3AA2507A7BC0DC66591A748EA1414F236887F7ECBE` | `7E1F5A4222CC2F67CE9323B3CA8863F1B643311C612C24D041C41D8780C8EEB2` |
| Vigencia previa a hoy | `8B141EECC4B2066C0CD78EDEC02C4DC629B64A0AA521D6CF3A373E642914E2C0` | `BBD40D0F5548A79BA18C7E872643ECED124996C0ADC938C974002745A6C3725A` | `8B141EECC4B2066C0CD78EDEC02C4DC629B64A0AA521D6CF3A373E642914E2C0` |
| Bloqueo de fila | `DCBFC5473EF0C61EA4DFF8909F05D6656E8C1A98FEAF6D7DC3E8DAD64EE0E22D` | `E8AD3717EB1A38787E525CC1BF6FBC48B860B7087917A1DF3576F21F83A01204` | `DCBFC5473EF0C61EA4DFF8909F05D6656E8C1A98FEAF6D7DC3E8DAD64EE0E22D` |
| Recarga de pantalla | `D48B76E6EC11D3E73F0583AEB0F4DCFA93662E95FB9EDBC92D276E4327012C28` | `BEABC327634CFD4D7C3D48627806C8B987005002F656177019D73C7D5C018867` | `D48B76E6EC11D3E73F0583AEB0F4DCFA93662E95FB9EDBC92D276E4327012C28` |
| Rangos solapados | `70A7F523825D0FDEE2B3AF7B05D19B336C4B868477F94B6AF8B2619E4D84496F` | `20E4E2122AF053F8C1397461DA4853EF748FF8F9D48599D9EBA3A764B58F6866` | `70A7F523825D0FDEE2B3AF7B05D19B336C4B868477F94B6AF8B2619E4D84496F` |
| Clave técnica al verificar emisión | `BEF8869EA6A06FC9C343F8518859B1B25AF829313B23E269AB512157E5C96371` | `FAB9DCBE4A6F2D49FC9FBCA65A85DB4FE1E764CAED828EB263AC15094DF454EA` | `BEF8869EA6A06FC9C343F8518859B1B25AF829313B23E269AB512157E5C96371` |
| NIT con cero inicial | `35C7E36C6F6AE16F613D8574FC44637FB14988A5DA477CD1BA7CE0DECD80B7FD` | `89946533AFB6ADB218CF5C5332AE6AA30D23B4AAC94F66C134136623D1B7A201` | `35C7E36C6F6AE16F613D8574FC44637FB14988A5DA477CD1BA7CE0DECD80B7FD` |
| Vigencia futura | `60F2091EE4E01D378DB9547CEACA6E74A22AAD889FF69D6DF8362BD7613E06A7` | `ABA077D64CEE5851EF84D32603347BEF556D158E5BBFFC8250CBF3C21D6EE1F7` | `60F2091EE4E01D378DB9547CEACA6E74A22AAD889FF69D6DF8362BD7613E06A7` |
| Bloqueo de fila, vuelta 1 (orquestador) | `AA18D71303ED9884EFFC89A984095057B458CEC89544FB137496BCB18253FC9B` | `F15B1BDE1359B1859EA7E25C5A9009DCFB223FAAAFBE952A04F3BC92C8E8DAC5` | `AA18D71303ED9884EFFC89A984095057B458CEC89544FB137496BCB18253FC9B` |
| Campos marcados (orquestador) | `46531513A29CF8C02936F537BCED9FD7A825C866884103C9FC1A98BFE5501B71` | `A17310A4BB97F82A83078E0910059BABDF03E8F5BB89A643F66173130504EACC` | `46531513A29CF8C02936F537BCED9FD7A825C866884103C9FC1A98BFE5501B71` |
| Candado de altas, sin llamada (orquestador) | `70A7F523825D0FDEE2B3AF7B05D19B336C4B868477F94B6AF8B2619E4D84496F` | `A590E8773637B6422081340F8A6C3DB21D92C9773830A7CA41A666365E128C2A` | `70A7F523825D0FDEE2B3AF7B05D19B336C4B868477F94B6AF8B2619E4D84496F` |
| Candado de altas, después de la comprobación (orquestador) | `70A7F523825D0FDEE2B3AF7B05D19B336C4B868477F94B6AF8B2619E4D84496F` | `3F8ACC1AC806A82FF13B91B79AFA30F33E90BAFF1A81558A326FAF1EFA17C869` | `70A7F523825D0FDEE2B3AF7B05D19B336C4B868477F94B6AF8B2619E4D84496F` |

También se alteraron de forma individual las diez validaciones e2e de prefijo en minúsculas, prefijo de cinco letras, rango desde cero, rango invertido, vigencia invertida, número de resolución no numérico, nota crédito vencida, versión fraccionaria, texto de espacios y razón social obligatoria para un cuerpo vacío. Cada alteración hizo fallar su caso y recuperó el SHA-256 original al restaurar el archivo.
