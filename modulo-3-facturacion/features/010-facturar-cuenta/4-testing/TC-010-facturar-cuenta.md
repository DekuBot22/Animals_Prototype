<!-- Feature M3-010 -->
<!-- Feature M3-005 -->
<!-- Feature M3-013 -->
# Casos de prueba de «Facturar cuenta»

**TC-010-facturar-cuenta** · 15 de diciembre de 2026 · Animals Prototype, Facturación y Caja 0.1.0 · Autor Claude (constructor de respaldo) · Revisión de Orquestación · P1.

**Parcial.** Antes de la auditoría pasaron en este entorno 736 de 823 pruebas de Jest (87 omitidas: PostgreSQL y RabbitMQ), 223 de 223 e2e y 73 de 73 de Vitest. Falta correr la integración con PostgreSQL de `facturar-cuenta.repository.spec.ts` y las dos rupturas con la base.

## Objetivo y referencias

Comprobar que el cajero factura los cargos elegidos de un tutor con el cálculo correcto, que dos cajeros no facturan el mismo cargo, que la factura se consulta e imprime con sus datos congelados y que el administrador puede descartar un cargo. Ver [especificación](../1-functional/facturar_cuenta.md), [plan](../2-technical/plan.md) e [implementación y rupturas](../3-implementation/implementacion.md).

## Prerrequisitos y entorno

Clínica con emisor, numeración de facturas `FE` (1 a 5000) y las cuatro tarifas (`GENERAL` 19 %). Cargos pendientes de Ana Gómez (tutor de M1) en la sede 1: una consulta de 60.000 `GENERAL` y un producto de 18.000 `EXCLUIDO`. Reloj fijo: 31 de diciembre de 2026, 23:30 en Bogotá.

Las pruebas unitarias y e2e usan acceso a datos en memoria con reversión real (`test/support/facturar-cuenta.ts`) y M1 simulado. Para la integración se necesita la migración `20261218000000_facturar_cuenta` aplicada y `TEST_DATABASE_URL`; cada prueba crea sus clínicas y las borra.

## Flujos de aceptación

| Caso y prueba | Pasos y datos | Resultado esperado | Resultado observado |
|---|---|---|---|
| US1.1 Factura (unitaria y e2e) | Facturar la consulta y el producto a nombre del tutor. | FE-1, subtotal 78.000,00, impuesto 11.400,00, total 89.400,00. Cargos `FACTURADO`. | Pasa en memoria. Con PostgreSQL: pendiente. |
| US1.2 Selección | Elegir 2 de 3 cargos. | El tercero sigue `PENDIENTE`. | Pasa en memoria. |
| US1.3 Hospitalización en curso | Facturar tres evoluciones antes del alta. Entregar el aviso y volver a facturar con la estancia. | 409 `HOSPITALIZACION_EN_CURSO` y luego una factura con cuatro cargos. | Pasa [Libera evoluciones](../../../test/e2e/liquidar-estancia-hospitalaria.e2e-spec.ts) en memoria con el consumidor de M3-005. Queda pendiente la integración con PostgreSQL. |
| US1.4 Sin configuración | Clínica sin emisor ni numeración. | 409 `CONFIGURACION_FISCAL_INCOMPLETA`. | Pasa en memoria (e2e). |
| US1.5 Facturación simultánea | Dos peticiones con los mismos cargos a la vez. | Una 201 y una 409 `CARGO_NO_PENDIENTE`; una sola factura. | Escrita en la integración; pendiente con PostgreSQL. |
| US1.6 Agrupación | Dos mascotas y dos atenciones. | Grupos por mascota y atención, con totales estimados. | Pasa en memoria. |
| US2.1 Impresión | Abrir la factura emitida. | Emisor, adquiriente, líneas con recargo e impuesto, totales, estado de pago y CUFE vacío. | Pasa en memoria y en Vitest (vista de impresión con `window.print()`). |
| US3.1 Descartar | El administrador descarta un cargo pendiente. | `DESCARTADO` con motivo y responsable. | Pasa en memoria y en Vitest. |
| US3.2 Ya facturado | Descartar un cargo facturado. | 409 `CARGO_NO_PENDIENTE`. | Pasa en memoria. |
| M3-009 T008 | El tutor de M1 con correo y dirección. | La factura copia esos datos. | Pasa en la unitaria y en la e2e. |
| M3-009 T010 | M1 caído al facturar. | 424 `PACIENTES_NO_DISPONIBLE`, sin factura, el consecutivo no avanza y el cargo sigue `PENDIENTE`. | Pasa en la unitaria y en la e2e. |

## Límites, controles y errores

| Prueba | Acción y expectativa | Resultado |
|---|---|---|
| Redondeo (T034, SC-002) | Tres líneas de 0,10 al 5 %: impuesto 0,01 por línea y 0,03 en total, no 0,02. | Pasa. |
| Importe | 9.999.999.999,99 se acepta; con recargo, impuesto, cantidad o suma que lo pase, 400 sobre `cargoIds`. | Pasa. |
| Orden de validaciones | Inexistente, luego no pendiente, luego otro tutor o sede, luego hospitalización. | Pasa. |
| Adquiriente | `CONSUMIDOR_FINAL` y `OTRO` no consultan a M1; `OTRO` incompleto da 409; formato inválido da 400. | Pasa. |
| Facturación electrónica | Tutor u otro sin correo da 409 antes del consecutivo; el consumidor final se emite. | Pasa. |
| Reversión | Un efecto que falla deja 422 `ERROR_INESPERADO` y nada guardado, ni el consecutivo. | Pasa. |
| Roles y sede | 401 sin sesión, 403 sin rol, 403 `SEDE_NO_PERMITIDA` sin sede o con otra; el cajero no descarta. | Pasa. |
| Cuerpo | `tutorId`, ids repetidos o mal formados, más de 500 ids, campos de más y carácter nulo dan 400. | Pasa. |
| Aislamiento por clínica | Otra clínica no ve ni factura cargos ni facturas ajenos. | Pasa en memoria; con PostgreSQL pendiente. |
| Cruce A,B y B,A | Ocho rondas sin interbloqueo ni 5xx. | Pendiente con PostgreSQL. |
| Consecutivos | Diez emisiones simultáneas dan FE-1 a FE-10 sin huecos. | Pendiente con PostgreSQL. |
| Restricciones | La base rechaza totales incoherentes y un cargo en dos líneas vigentes. | Pendiente con PostgreSQL. |
| Frontend | Lista, selección, hospitalización sin casilla, los tres adquirientes, recarga ante `CARGO_NO_PENDIENTE`, descarte solo del administrador e impresión. | Pasa (12 de 12). |

## Defectos y riesgos

Sin defectos abiertos. Riesgos: el SQL no se ha ejecutado contra PostgreSQL; el rendimiento de NFR-002 no se midió; el `vite build` del frontend no se corrió.

## Comprobaciones de auditoría

En el cierre conjunto de M3-010 y M3-011 pasaron 760 de 856 pruebas de Jest con 96 omitidas y 242 de 242 e2e. Los números de Vitest de la entrega previa no incluyen estas correcciones.

| Prueba | Resultado |
|---|---|
| Bloqueo único por clínica, ORDER BY id y FOR UPDATE. Identidad de la transacción en cada paso. Agotamiento en siguiente con 409 y sin escrituras. | Pasan las unitarias y se detectaron las dos rupturas. |
| Agrupación de Luna y Max en dos atenciones, cuatro grupos con importes. | Pasa la e2e «Agrupación» con cuatro grupos. |
| Integración de búsqueda a las 04:30 y 05:00 UTC, orden de líneas, T029, SC-002, NFR-002 y SIN_RESOLUCION_VIGENTE entre verificación y numeración. | Pendiente con PostgreSQL. |
| Cambio de sede, ausencia de sede, CUFE y DIAN, mensaje al recargar tras descarte. | Vitest pendiente. CUFE y cambio de sede comprobados también con React y jsdom en Node, incluidas las rupturas. |

## Caso de auditoría de fechas

En `facturar-cuenta.e2e-spec.ts`, «fecha extrema» pasa en ambos filtros. GET /api/facturas con desde o hasta igual a 9999-12-31 responde 400 DATOS_INVALIDOS e identifica el campo. Al aceptar indebidamente ambos límites, los dos casos detectaron el 200.

<!-- Feature M3-008 -->
### Regresión de emisión

La e2e «Venta» de M3-008 pasa con adquiriente consumidor final, tutor nulo, IVA de 32.300 y total de 202.300. «Con NIT» confirma el adquiriente al consultar la factura. Se conserva la suite de cuentas. La persistencia del nuevo origen queda para la integración de M3-008.

<!-- Feature M3-008 -->
<!-- Feature M3-012 -->
## Regresiones de venta y pago

- Pasa «fecha histórica de Bogotá en desde» en `facturar-cuenta.e2e-spec.ts`. Con `desde=1800-01-01` se obtiene 200. Pasa «EmisionFacturaService emite VENTA_MOSTRADOR sin tutor» en `facturar-cuenta.service.spec.ts`.
- Pasan «Pago total», «Pago mixto» y «Devolución» en `registrar-pago.e2e-spec.ts`. El detalle coincide con la lista, incluido el pago devuelto. Los casos anteriores sin movimientos siguen recibiendo una lista vacía.
- En `RegistrarPagoPage.test.tsx` queda para Vitest el enlace «Cobrar» del cajero y su ausencia para administrador, factura anulada o saldo cero.

<!-- Feature M3-013 -->
## Regresión de M3-013 (efecto de emisión y estado DIAN)

- M3-013 reemplaza el efecto neutro por `EfectoTransmision`. Las pruebas de M3-010 no se modificaron y siguen pasando: sus aplicaciones en memoria usan sus propios efectos (`opciones.efectos`) o clínicas con la facturación electrónica inactiva.
- La respuesta de `POST /api/facturas` trae el `estadoDian` real desde M3-014 (`PENDIENTE` con la facturación activa, `NO_APLICA` con la inactiva; e2e de M3-013). `estadoDian` de la factura vale `NO_APLICA` sin transmisión (e2e «Inactiva» de M3-013) y el estado de la transmisión cuando existe (e2e «Aceptada», «Sin conexión»). Ver [TC-013](../../013-transmitir-factura-electronica/4-testing/TC-013-transmitir-factura-electronica.md).
- El detalle agrega `origen`, `notaCredito` y `reemplazaA` (M3-014). Las pruebas de M3-010 siguen pasando sin cambios; los campos nuevos los prueba [TC-014](../../014-anular-factura/4-testing/TC-014-anular-factura.md).
