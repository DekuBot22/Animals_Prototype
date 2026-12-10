<!-- Feature M2-004 -->
# Especificación de pruebas de Consultar catálogo de servicios (M1)

**Caso** TC-004-ConsultarCatalogoDeServiciosM1  
**Producto** M2 Agenda y Hospitalización v0.1.0  
**Fecha** 2026-12-09  
**Autor** Constructor M2  
**Responsable actual** Orquestación  
**Prioridad** P1  
**Estado** Pruebas locales ejecutadas. Medición del p95 de M1 pendiente.

[Especificación funcional](../1-functional/consultar_catalogo_de_servicios_m1.md) · [Plan](../2-technical/plan.md) · [Implementación](../3-implementation/implementacion.md)

## Objetivo y entorno

Verificar el listado de servicios y la consulta de la duración mediante un stub HTTP de Pacientes. Las e2e prueban el endpoint de Agenda con el puerto sustituido y JWT de prueba.

## Flujo y resultados

| Escenario | Acción y resultado esperado | Prueba automática | Resultado real |
|---|---|---|---|
| US1 · Agendables | Listar seis servicios agendables y recibir los seis con su duración. | Contrato «Agendables», unitaria «Agendables» y e2e «permite consultar el catálogo». | Pasan con filtro predeterminado, cabeceras y los cuatro campos del listado. |
| US1 · Archivado | Consultar un ID que M1 devuelve como archivado con 404. Se informa `SERVICIO_NO_ENCONTRADO`. | Contrato y unitaria «Archivado». | Pasan en el cliente y el caso de uso. El uso al agendar corresponde a M2-005. |
| US1 · M1 caído | Consultar el catálogo cuando M1 excede el timeout. Se informa `424 PACIENTES_NO_DISPONIBLE`. | Contrato y unitaria «M1 caído» y e2e «devuelve el 424». | Pasan. El uso desde disponibilidad corresponde a M2-005. |

## Límites y regresiones

| Caso | Prueba automática | Resultado real |
|---|---|---|
| Listado y detalle agendables | Unitaria «Agendables», e2e «devuelve el catálogo paginado sin los precios enviados por M1», unitaria «M2 no guarda precios» y contrato «Agendables». | Pasan. El listado conserva su paginación y devuelve solo ID, código, nombre y duración. El detalle conserva código, nombre y duración. La unitaria y la e2e del listado detectaron los precios adicionales al reenviar el objeto de M1. |
| Catálogo malformado, HTTP 503 y duración inválida | Contratos «traduce a 424 un catálogo con», «traduce HTTP 503» y unitaria «rechaza una duración inválida». | Pasan. Dan 424 los nueve cuerpos malformados y el 503. El modelo rechaza duraciones de cero, negativas y fraccionarias. |
| Categoría desconocida y precios ajenos a Agenda | Contrato «acepta una categoría desconocida». | Pasa. Los datos agendables y la página se conservan con categoría e impuesto desconocidos, precio numérico y precios por tamaño nulos. |
| Filtro `q` de 101 caracteres | E2e «rechaza q con 101 caracteres en el catálogo antes de consultar M1». | Pasa con `400 DATOS_INVALIDOS` y cero llamadas al puerto. |
| Roles, filtro explícito, errores y documentación HTTP | E2e de roles, token, filtros, 424 y OpenAPI. | Pasan con 200, 400, 401, 403 y 424 según el caso. |
| p95 menor de 150 ms en M1 | Medición en M1. | Pendiente. T017 queda abierta. |

El detalle de las rupturas y de la restauración por SHA-256 figura en la [implementación](../3-implementation/implementacion.md).

La corrida de cierre aprobó 360 pruebas Jest en 34 suites, incluidas 14 de S-M1-02 y 8 unitarias de M2-004. Las 124 e2e pasaron en 6 suites, incluidas las 26 de la suite compartida de consultas.

Jest registró 33 omisiones. En `test/integration`, 26 pruebas de PostgreSQL se omitieron sin `TEST_DATABASE_URL` (12 de outbox, inbox y consecutivo, 6 de jaulas, 5 de horarios y 3 de errores Prisma), y 6 de RabbitMQ se omitieron sin `TEST_RABBITMQ_URL`. La prueba restante, en `test/architecture/repositorio.spec.ts`, solo aplica a la plantilla base.
