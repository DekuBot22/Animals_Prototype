<!-- Feature M2-003 -->
# Especificación de pruebas de Consultar paciente y tutor (M1)

**Caso** TC-003-ConsultarPacienteYTutorM1  
**Producto** M2 Agenda y Hospitalización v0.1.0  
**Fecha** 2026-12-09  
**Autor** Constructor M2  
**Responsable actual** Orquestación  
**Prioridad** P1  
**Estado** Pruebas locales ejecutadas.

[Especificación funcional](../1-functional/consultar_paciente_y_tutor_m1.md) · [Plan](../2-technical/plan.md) · [Implementación](../3-implementation/implementacion.md)

## Objetivo y entorno

Verificar la búsqueda y ficha que Agenda consulta a Pacientes, el contrato HTTP y el comportamiento ante fallas. Las pruebas de contrato usan un stub de M1 en loopback. Las e2e prueban la aplicación completa con JWT de prueba y un doble del puerto.

## Flujo y resultados

| Escenario | Acción y resultado esperado | Prueba automática | Resultado real |
|---|---|---|---|
| US1 · Búsqueda | Buscar «lun». Se reciben dos mascotas con sus tutores y estados y los datos de paginación. | Contrato «Búsqueda» y e2e «permite consultar pacientes sin sede». | Pasan. |
| US1 · Ficha | Consultar Luna. La ficha trae la alerta de penicilina, el contacto, el documento y la autorización de recordatorios del tutor. | Contrato «Ficha» y e2e «permite consultar pacientes sin sede». | Pasan. La ficha requiere una sola llamada. |
| US1 · No existe | Simular un 404 de M1. Conservar `MASCOTA_NO_ENCONTRADA` y el mensaje sin reintentar ni abrir el circuito. | Contrato «No existe» y e2e «devuelve el 404 de la ficha como ErrorApi». | Pasan. Seis consultas generan seis peticiones y el circuito sigue cerrado. |
| US1 · M1 caído | Demorar el stub 650 ms. La búsqueda devuelve `424 PACIENTES_NO_DISPONIBLE`. | Contrato «M1 caído» y e2e «devuelve el 424». | Pasan. El stub recibe una llamada. |

## Límites y regresiones

| Caso | Prueba automática | Resultado real |
|---|---|---|
| Ficha malformada o JSON ilegible | Contrato «Cuerpo malformado» y «rechaza JSON ilegible». | Pasan con 424. |
| Búsqueda malformada | Contrato «traduce a 424 una búsqueda con». | Pasan los cinco casos. Se rechazan la ausencia de `items`, el tamaño mayor que 100, el exceso de elementos y los valores inválidos de `estado` o `tamano`. |
| Clasificación de 404 del cliente base | Contrato «traduce a 424 un 404 sin mensaje» y «conserva el error de negocio de un 404». | El cuerpo sin mensaje da 424. Con código y mensaje válidos se conserva el 404 de negocio. |
| Identificador de mascota inválido | E2e «devuelve 404 MASCOTA_NO_ENCONTRADA para abc sin llamar al puerto». | Pasa con 404 y cero llamadas al puerto. Al quitar el pipe, la prueba falló porque recibió 200. |
| Sin copia de ficha | Unitaria «Ficha consulta de nuevo cada vez». | Pasa. Una segunda consulta devuelve los datos vigentes del puerto, incluso si pasa a fallecida. |
| Regla de atención | Unitarias «MascotaAtendible rechaza» y «MascotaAtendible acepta». | Pasan. El uso al agendar y hospitalizar corresponde a M2-005 y M2-012. |
| Consulta directa de tutor | Contrato «Tutor consulta la ruta de M1». | Pasa con los datos del tutor y conserva `TUTOR_NO_ENCONTRADO` en el 404. |
| Fallos de M1 y seguimiento | Contrato «interpreta HTTP», «traduce el error de red», «Cinco fallos seguidos», «prueba de nuevo a los 30 segundos» y «Las tres cabeceras». | Pasan. Cinco llamadas fallidas bloquean la sexta y la prueba posterior al intervalo recupera las consultas. |
| Roles, búsqueda corta, paginación y OpenAPI | E2e de roles, token, `q`, paginación y OpenAPI. | Pasan con 200, 400, 401 y 403 según el caso. |

El detalle de las rupturas y de la restauración por SHA-256 figura en la [implementación](../3-implementation/implementacion.md).

La corrida de cierre aprobó 360 pruebas Jest en 34 suites, incluidas 20 de S-M1-01 y 7 unitarias de M2-003. Las 124 e2e pasaron en 6 suites, incluidas las 26 de la suite compartida de consultas.

Jest registró 33 omisiones. En `test/integration`, 26 pruebas de PostgreSQL se omitieron sin `TEST_DATABASE_URL` (12 de outbox, inbox y consecutivo, 6 de jaulas, 5 de horarios y 3 de errores Prisma), y 6 de RabbitMQ se omitieron sin `TEST_RABBITMQ_URL`. La prueba restante, en `test/architecture/repositorio.spec.ts`, solo aplica a la plantilla base.
