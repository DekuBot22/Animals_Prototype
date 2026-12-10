<!-- Feature M2-004 -->
# Implementación de Consultar catálogo de servicios (M1)

[Especificación funcional](../1-functional/consultar_catalogo_de_servicios_m1.md) · [Plan técnico](../2-technical/plan.md) · [Casos de prueba](../4-testing/TC-004-consultar-catalogo-de-servicios-m1.md)

## Archivos por capa

| Capa | Archivos en Agenda | Cobertura |
|---|---|---|
| Dominio | `src/domain/model/citas/servicio-agendable.ts` y `src/domain/errors/servicio-no-encontrado.error.ts` | Código, nombre y duración entera positiva. Mensaje de servicio inexistente o archivado. |
| Puertos | `src/domain/ports/in/citas/consultar-catalogo-de-servicios-m1.use-case.ts` y `src/domain/ports/out/pacientes.port.ts` | Listado y detalle con el puerto compartido de M2-003. |
| Aplicación | `src/application/services/citas/consultar-catalogo-de-servicios-m1.service.ts` | FR-002. Aplica `agendable=true` por defecto, recorta el término de búsqueda y devuelve los cuatro campos del listado con su paginación si está presente. |
| Entrada HTTP y configuración | `src/infrastructure/adapters/in/http/citas/consultar-catalogo-de-servicios-m1.controller.ts`, `src/infrastructure/config/citas.module.ts` y `src/app.module.ts` | Ruta con JWT, roles y OpenAPI. |
| Salida HTTP | `src/infrastructure/adapters/out/http/{pacientes-http.client,contrato-pacientes}.ts` (usa `cliente-http-base.ts` de la base sin cambios) | FR-001. Valida la estructura del catálogo y sus campos de Agenda. Obtiene el detalle y reutiliza el circuito y el contexto de M2-003. |
| Pruebas | `test/unit/citas/consultar-catalogo-de-servicios-m1.service.spec.ts`, `test/contract/s-m1-02.client.contract.spec.ts`, `test/e2e/consultas-pacientes-m1.e2e-spec.ts` y `test/support/pacientes.ts` | Escenarios funcionales, validación del contrato, roles y errores. |

## Recorrido

1. `GET /api/pacientes/servicios` permite a recepción y administración listar los servicios de M1. El cliente reenvía los filtros a `GET /api/servicios`. El caso de uso devuelve `servicioId`, `codigo`, `nombre` y `duracionMin`. Si M1 incluye `pagina`, `tamanoPagina` y `total`, el adaptador los valida y Agenda los devuelve.
2. `obtenerServicio` consulta a M1 por ID y devuelve al dominio solo código, nombre y duración. Un servicio archivado conserva `SERVICIO_NO_ENCONTRADO`. Si Pacientes falla, el listado y el detalle responden 424 sin sustituir datos.
3. Agenda acepta extensiones del catálogo de M1, como nuevas categorías, y solo publica los campos del servicio agendable. La copia de código, nombre y duración en la cita y el uso desde disponibilidad corresponden a M2-005.

## Decisiones y dependencias

- El contrato común omite el máximo del filtro `q` en la línea 846. Agenda aplica el máximo de 100 caracteres del DTO de M1 en `catalogo-servicios.dto.ts:34`. [Contrato común](../../../../docs/contratos-integracion.md)
- El p95 de M1 queda pendiente. La verificación del encargo usa un stub y comprueba resiliencia e interpretación de respuestas.

## Cómo probar

En Agenda, ejecutar `npm test -- --runInBand test/contract/s-m1-02.client.contract.spec.ts test/unit/citas/consultar-catalogo-de-servicios-m1.service.spec.ts` y `npm run test:e2e -- --runInBand test/e2e/consultas-pacientes-m1.e2e-spec.ts`. La prueba del circuito compartido está en `test/contract/s-m1-01.client.contract.spec.ts`.

La corrida de cierre aprobó las 14 pruebas de S-M1-02 y las 8 unitarias de M2-004. En todo Agenda pasaron 360 pruebas Jest en 34 suites y 124 e2e en 6 suites, incluidas las 26 e2e de la suite compartida. Se omitieron 26 pruebas de PostgreSQL, 6 de RabbitMQ y 1 de arquitectura exclusiva de la plantilla.

## Rupturas controladas

Cada variante provocó una aserción fallida en Jest. Se restauraron los bytes originales después de cada ejecución y se comparó el SHA-256.

| Regla | Cambios temporales | Fallo observado |
|---|---|---|
| Conservar el 404 de servicio archivado | Traducirlo a `MASCOTA_NO_ENCONTRADA`. | «Archivado» detectó código y mensaje incorrectos. |
| El detalle agendable lleva código, nombre y duración | Devolver todos los campos recibidos en el mapeo de dominio y, en otra ejecución, en la respuesta del detalle al caso de uso. | «M2 no guarda precios» y «Agendables» detectaron los campos adicionales. |
| El listado devuelve los cuatro campos del servicio agendable | Reenviar desde el caso de uso la respuesta completa del puerto. | La unitaria «Agendables aplica el filtro predeterminado y devuelve el listado sin precios» y la e2e «devuelve el catálogo paginado sin los precios enviados por M1» detectaron `precioBase`, `preciosPorTamano` y otros campos adicionales. |
| Resiliencia y cabeceras compartidas | Variantes del cliente y del circuito de M1. | Registradas en la [implementación de M2-003](../../003-consultar-paciente-y-tutor-m1/3-implementation/implementacion.md). |
| Catálogo con `servicioId` que no es UUID (orquestador) | Validar `servicioId` como texto en lugar de UUID en `contrato-pacientes.ts` | Falló «traduce a 424 un catálogo con servicioId que no es UUID». |
| `q` de más de 100 caracteres (orquestador) | Quitar `@MaxLength(100)` del controlador del catálogo | Falló la e2e «rechaza q con 101 caracteres en el catálogo antes de consultar M1». |
| Duración no positiva (orquestador) | Quitar la validación de `duracionMin` solo en `contrato-pacientes.ts` | No falló: el modelo de dominio `ServicioAgendable` también la rechaza (doble validación, a propósito). |

SHA-256 finales de M2-004. Los archivos compartidos con M2-003 figuran en su [tabla de SHA-256](../../003-consultar-paciente-y-tutor-m1/3-implementation/implementacion.md#rupturas-controladas).

| Archivo | SHA-256 |
|---|---|
| `servicio-agendable.ts` | `4c9f6bf216233b1afd907d0b851dc78b06026724698cb928478f3213d5f0b5f6` |
| `consultar-catalogo-de-servicios-m1.service.ts` | `b0c769db77168691c034d82ea9ac11f675d4097e0807b6979e84c7afcb13baac` |
| `consultar-catalogo-de-servicios-m1.use-case.ts` | `e6d1ad64755fd3bea4a9b482626795e51a7d3b26772d6655c0941bd20a542551` |
| `consultar-catalogo-de-servicios-m1.controller.ts` | `a0fac8892a12c19c246afbb7b59406de1724795677d8b99b1b09402fb6694485` |
| `s-m1-02.client.contract.spec.ts` | `3f5c57c53d4c5fb4e2b2e1ca572e5c0a983b56ed6024595a166aa32d05f502ec` |
| `consultar-catalogo-de-servicios-m1.service.spec.ts` | `eecdbd07147c59e3b0e8b24de9c101219c7ace1f07b34e71c499b51d3e7f3ff1` |
