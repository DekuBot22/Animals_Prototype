<!-- Feature M2-014 -->
# Especificación de pruebas de Trasladar de jaula

**Identificador** TC-014-trasladar-de-jaula  
**Producto** Animals Prototype · M2 Agenda y Hospitalización  
**Autor** Codex  
**Responsable de revisión** Orquestador  
**Prioridad** P1  
**Estado** Backend verificado, frontend pendiente de ejecución

[Especificación](../1-functional/trasladar_de_jaula.md) · [Plan](../2-technical/plan.md) · [Implementación](../3-implementation/implementacion.md)

## Objetivo y precondiciones

Verificar el traslado de un paciente de una jaula a otra dentro de la sede activa. Usar un token veterinario, una estancia activa con versión conocida y un tramo abierto. Fijar el reloj después del inicio del tramo. En las pruebas e2e, M1 y el almacenamiento son dobles. En integración, aplicar las migraciones existentes a una base PostgreSQL de prueba y definir `TEST_DATABASE_URL`.

## Escenarios de aceptación

| Caso | Datos y acción | Resultado esperado | Prueba y resultado |
|---|---|---|---|
| TC-014-01 · Traslado | Luna está en G-03 desde ayer. Enviar POST al traslado con UCI-01, motivo y versión vigente. Consultar el GET de detalle. | 201 con fecha local y versión incrementada. G-03 termina al inicio de UCI-01. El tramo nuevo tiene tarifa de 150.000, categoría vigente y motivo recortado. | «Traslado» en `trasladar-de-jaula.e2e-spec.ts`. Pasó. |
| TC-014-02 · Pasa a infeccioso | Enviar `infeccioso: true` con una jaula general. Repetir con una de aislamiento. | 409 `REQUIERE_AISLAMIENTO` en general. 201 y estancia infecciosa en aislamiento. | «Pasa a infeccioso» en `trasladar-de-jaula.e2e-spec.ts`. Pasó. |
| TC-014-03 · Misma jaula | Enviar el identificador de G-03 como destino. | 409 `MISMA_JAULA` con el mensaje del plan. | «Misma jaula» en `trasladar-de-jaula.e2e-spec.ts`. Pasó. |
| TC-014-04 · Con alta | Intentar trasladar una estancia cerrada con una versión obsoleta y M1 indisponible. Repetir con una estancia cerrada en PostgreSQL. | 409 `HOSPITALIZACION_CERRADA` antes de evaluar la versión o consultar M1. | «Con alta» en e2e, «La estancia CERRADA…» en la unitaria y «Estancia cerrada…» en PostgreSQL. Pasaron. |

## Casos límite y criterios de éxito

| Caso | Datos y acción | Resultado esperado | Prueba y resultado |
|---|---|---|---|
| TC-014-05 · Reglas de jaula | Intentar una jaula de otra sede, archivada, inexistente, fuera de servicio, ocupada o demasiado pequeña. | 404 en sede ajena, archivo o inexistencia. 409 según la incompatibilidad de las demás. | Casos «Jaula %s» y «Rechaza…» en e2e. Pasaron. |
| TC-014-06 · Infeccioso irreversible | Enviar `false` para una estancia infecciosa con una jaula destino ocupada. | 400 con el detalle en `infeccioso` antes de consultar la ocupación. La estancia conserva el estado infeccioso. | «Un caso infeccioso no vuelve a no infeccioso aunque el destino esté ocupado» en e2e. Pasó. |
| TC-014-07 · Versión y reloj | Enviar una versión obsoleta o fijar el reloj en un instante igual o anterior a `desde`. | 409 `VERSION_EN_CONFLICTO`. La versión obsoleta se rechaza antes de consultar M1. El reloj inválido deja intactos los tramos. | «La versión obsoleta…» y «Reloj igual o anterior…» en e2e y «La estancia ACTIVA…» en la unitaria. Pasaron. |
| TC-014-08 · Entrada, rol y sede | Enviar un campo inválido, un UUID de ruta incorrecto, una credencial sin rol o una sede ausente o fuera del token. Buscar una estancia de otra sede o clínica. | 400, 401, 403 o 404 según el dato o contexto. En PostgreSQL, el 404 de sede deja intactos la estancia y sus tramos. | Grupos de validación, autenticación, rol y sede en e2e y «Estancia de otra sede…» en PostgreSQL. Pasaron. |
| TC-014-09 · Ficha de M1 | Simular mascota inexistente y dependencia indisponible. | Se conservan el 404, el 424 y el mensaje. | «Propaga de M1…» en e2e y «Conserva el error de M1…» en la unitaria. Pasaron. |
| TC-014-10 · SC-001 y NFR-001 | Encadenar traslados y consultar los tramos de las estancias activas. | Un tramo abierto por estancia y periodos contiguos sin solapamiento. | SC-001 en e2e y PostgreSQL. Pasaron. |
| TC-014-11 · Aislamiento | Duplicar UUID de jaula, estancia y tramo entre clínicas. Trasladar en una de ellas. | Solo cambia la clínica activa. | «Aislamiento» en integración. Pasó. |
| TC-014-12 · Carreras | Forzar la espera entre dos traslados, traslado e ingreso, traslado y cambio de estado, y traslado y marca de alta. | La operación que espera recibe el conflicto pactado. Si el índice rechaza la inserción, se conserva el tramo anterior. | Cuatro casos de concurrencia en PostgreSQL. Pasaron. |
| TC-014-13 · OpenAPI | Consultar `/docs-json`. | El POST muestra rol, cabecera, parámetros, ejemplo y errores. | «OpenAPI documenta…» en e2e. Pasó. |

## Comprobación de pantalla

| Paso | Acción | Resultado esperado | Resultado |
|---|---|---|---|
| 1 | Abrir el tablero con y sin rol veterinario. | «Trasladar» solo aparece para el veterinario y junto a un ocupante. | Vitest escrito. Ejecución pendiente. |
| 2 | Abrir el formulario y activar «Caso infeccioso». Repetir con una estancia infecciosa. | La consulta de jaulas disponibles pide el área `AISLAMIENTO` con la casilla marcada. Si el caso ya era infeccioso, la casilla está marcada y deshabilitada. El servidor valida el tamaño al trasladar. | Vitest escrito. Ejecución a cargo del orquestador. |
| 3 | Elegir destino e ingresar un motivo. Confirmar con la casilla marcada y repetir para una estancia no infecciosa con la casilla sin marcar. | Se envía la versión del detalle y el valor booleano de `infeccioso`. Con la casilla sin marcar se envía `false`. Se cierra el formulario y se recarga el tablero. | Vitest escrito. Ejecución a cargo del orquestador. |
| 4 | Simular conflicto de versión y de ocupación. | Se muestra el mensaje de `ErrorApi`. Se recargan detalle, disponibilidad y tablero. El siguiente envío usa la versión nueva. | Vitest escrito. Ejecución pendiente. |
