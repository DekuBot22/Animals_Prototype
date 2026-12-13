<!-- Feature M2-015 -->
# Especificación de pruebas de Registrar alta hospitalaria

**Identificador** TC-015-registrar-alta-hospitalaria  
**Creado** 2026-12-12  
**Producto** Animals Prototype · M2 Agenda y Hospitalización  
**Autor** Codex  
**Responsable de revisión** Orquestador  
**Prioridad** P1 (alta) y P2 (previa)  
**Estado** Backend verificado, ejecución de Vitest y build de Vite pendientes

[Especificación](../1-functional/registrar_alta_hospitalaria.md) · [Plan](../2-technical/plan.md) · [Implementación](../3-implementation/implementacion.md)

## Objetivo y precondiciones

Verificar el cierre de una estancia, la liberación de la jaula y la liquidación por fecha local. La estancia tiene un tramo abierto y la solicitud usa su versión vigente. Para la e2e se usa una app Nest con almacenamiento en memoria, un JWT firmado de prueba y un reloj fijo. En integración se usan las migraciones existentes, `TEST_DATABASE_URL` y, para la publicación, `TEST_RABBITMQ_URL`.

## Escenarios de aceptación

| Caso | Datos y acción | Resultado esperado | Prueba y resultado |
|---|---|---|---|
| TC-015-01 · Alta | Ingreso el 2 de diciembre de 2026 a las 00:20. POST del alta el 4 a las 11:00 de Bogotá. | 200 con offset, noches del 2 y 3, jaula libre y `ALTA_REGISTRADA` en el outbox. | «Alta» en `registrar-alta-hospitalaria.e2e-spec.ts` y «Alta» en PostgreSQL con nuevo ingreso en la misma jaula. Pasaron. |
| TC-015-02 · Con traslado | G-03 a 80.000, traslado a UCI-01 a 150.000 el 3 a las 10:00 y alta el 4. Repetir tras cambiar el precio actual de ambas jaulas. | El 2 se cobra G-03 a 80.000 y el 3 UCI-01 a 150.000. | «Con traslado» e2e y «SC-002: Con traslado» con PostgreSQL. Pasaron. |
| TC-015-03 · Mismo día | Registrar ingreso y alta en la misma fecha local. Repetir con traslado dentro de esa fecha. | Una noche a la tarifa congelada del tramo abierto al alta. | «Mismo día» e2e y «Mismo día con traslado» en `calculadora-noches.spec.ts`. Pasaron. |
| TC-015-04 · Cerrada | Registrar el alta e intentar otra alta, una previa y un traslado. | Cada operación posterior recibe 409 `HOSPITALIZACION_CERRADA` y el mensaje de la especificación. | «Cerrada» e2e. Pasó. |
| TC-015-05 · Vista previa | Estancia de tres noches. Consultar previa y confirmar con el mismo reloj. | El GET devuelve fecha, jaula y tarifa de cada noche, total base y las mismas noches del POST. La consulta deja la estancia y el outbox intactos. | «Vista previa» e2e y unitarias de cálculo, decimal y escrituras en `registrar-alta-hospitalaria.service.spec.ts`. Pasaron. |

## Casos límite y criterios de éxito

| Caso | Datos y acción | Resultado esperado | Prueba y resultado |
|---|---|---|---|
| TC-015-06 · Corte local | Ingresar a las 00:20, 23:59 o a las 23:59:59.000, .500 y .999 con el alta al día siguiente. Trasladar a las 23:59:59.000, .500, .999, 00:00:00 y 00:00:01. Probar también Tokio, un cambio de hora en São Paulo y 30 noches con varios traslados. | El corte es el último milisegundo de la fecha local. Se asigna cada fecha al tramo vigente en el corte y se conservan orden y tarifa. Todo ingreso tiene noche en su primera fecha. | Casos parametrizados y bordes en `calculadora-noches.spec.ts`. Pasaron. |
| TC-015-07 · Datos, rol, sede y versión | Usar versiones omitidas, 0, negativas, 1e21, no enteras u obsoletas, reloj igual al inicio del tramo, motivos e indicaciones inválidos, token ausente y sedes ajenas. Probar texto de 2000 puntos de código. | 400, 401, 403, 404 o 409 según el supuesto. El texto válido se recorta y se guarda. | Grupos e2e de validación, roles y sede. Unitarias de orden y versión antes y después del bloqueo. Pasaron. |
| TC-015-08 · Contrato y SC-001 | Registrar alta con copias de mascota y tutor. Comparar el sobre escrito con el ejemplo del contrato, incluyendo importes, offsets y noches. Forzar una liquidación sin noches y un tramo ausente. | Sobre exacto con al menos una noche, sin medicamentos, procedimientos ni otros campos. Un fallo de cálculo interrumpe el alta antes del outbox. Un tramo ausente responde 409 `VERSION_EN_CONFLICTO` en el alta y en la vista previa, nunca 422. | `alta-registrada.publicacion.contract.spec.ts` y unitaria SC-001. Pasaron. |
| TC-015-09 · Aislamiento | Repetir UUID de jaula, estancia y tramo en dos clínicas con tarifas distintas. | Solo se liquida y cierra la estancia de la clínica del token y solo se escribe su evento. | «Aísla el cierre…» en PostgreSQL. Pasó. |
| TC-015-10 · NFR-001 | Forzar un error tras insertar el sobre y antes de confirmar. Reintentar con la misma versión. | PostgreSQL revierte tramo, estancia y outbox. El reintento guarda el alta y una fila de evento. | «NFR-001» en PostgreSQL. Pasó. |
| TC-015-11 · Concurrencia | Forzar los dos órdenes de alta y traslado, y los dos órdenes de alta e inactivación. | Se observa la espera real. Los conflictos son 409. El resultado conserva un tramo abierto en la estancia activa y ninguno en la cerrada. | Cuatro casos parametrizados en PostgreSQL. Pasaron. |
| TC-015-12 · T018 de M2-011 | Recibir `MASCOTA_INACTIVADA` y confirmar el alta por fallecimiento con la versión actualizada. | Estancia marcada en la recepción, luego cerrada con su tramo y con `ALTA_REGISTRADA` de motivo `FALLECIMIENTO`. | «T018 de M2-011» en PostgreSQL. Pasó. |
| TC-015-13 · RabbitMQ | Ligar una cola exclusiva temporal a `veterinaria.events` con `agenda.alta.registrada`. Dar el alta y ejecutar el relevo. | El sobre recibido coincide con el persistido y se marca la publicación confirmada. | «El relevo publica…» con PostgreSQL y RabbitMQ. Pasó. |
| TC-015-14 · OpenAPI | Consultar `/docs-json`. | Ambos endpoints documentan roles, parámetros, ejemplos y errores. El POST exige la cabecera de sede activa. | «OpenAPI documenta…» e2e. Pasó. |

## Comprobación de pantalla

| Paso | Acción | Resultado esperado | Resultado |
|---|---|---|---|
| 1 | Abrir «Alta» desde el tablero con los roles veterinario, administrador y recepción. | El enlace abre la previa para veterinario y administrador. Recepción no recibe el enlace. | Vitest escrito. Ejecución pendiente. |
| 2 | Abrir la previa y comparar ambos roles permitidos. | Se ven el resumen, las fechas locales, la tabla, el total y el aviso de impuestos. El formulario aparece para el veterinario. | Vitest escrito. Ejecución pendiente. |
| 3 | Confirmar con motivo e indicaciones. | POST con sede activa y versión del detalle. Éxito con las noches cobradas y enlace al tablero. | Vitest escrito. Ejecución pendiente. |
| 3b | Abrir directamente `/hospitalizacion/h-1/alta` con el rol recepción. | La guarda redirige al inicio, no muestra la pantalla y no consulta la estancia. | Vitest escrito. Ejecución pendiente. |
| 4 | Simular un conflicto de versión y consultar una estancia cerrada. | Se muestra el mensaje del conflicto y se actualizan detalle y previa. La estancia cerrada muestra «La hospitalización ya tiene alta.». | Vitest escrito. Ejecución pendiente. |

## Severidad de defectos

| Severidad | Criterio |
|---|---|
| Crítica | Divergencia entre alta y outbox, doble ocupación o acceso a otra clínica. |
| Mayor | Cálculo de noches o tarifa incorrectos, o alta bloqueada para un veterinario autorizado. |
| Menor | Problema visual con los datos y las acciones disponibles. |
