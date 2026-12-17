<!-- Feature M2-012 -->
# Especificación de pruebas de Registrar ingreso a hospitalización

**Caso** TC-012-RegistrarIngresoAHospitalizacion  
**Producto** M2 Agenda y Hospitalización v0.1.0  
**Fecha** 2026-12-12  
**Autor** Codex · **Responsable** Orquestación · **Prioridad** P1  
**Estado** Vuelta 1 verificada con Supertest, Jest, Vitest y PostgreSQL 16 (86 de 86, 12-dic-2026). En el tramo de cierre queda pendiente Vitest del enlace de salida en M1.

[Especificación funcional](../1-functional/registrar_ingreso_a_hospitalizacion.md) · [Plan](../2-technical/plan.md) · [Implementación](../3-implementation/implementacion.md)

## Objetivo y entorno

Verificar que un veterinario de la sede ingresa una mascota activa en una jaula compatible y libre. Supertest arranca la aplicación completa con tokens RS256, reloj fijo y adaptadores en memoria. Vitest usa las pantallas y el cliente HTTP de M2 con respuestas simuladas. PostgreSQL requiere las migraciones de Agenda, una base de pruebas y `TEST_DATABASE_URL`.

En entorno manual, usar una sesión de veterinario habilitada para la sede, Luna mediana y activa, y una jaula general G-03 activa con tarifa de 80.000. Preparar una jaula de aislamiento y una mascota gigante para los rechazos. Para edición hace falta una sesión administrativa.

## Escenarios de aceptación

| Escenario | Acción y resultado esperado | Prueba automática | Resultado |
|---|---|---|---|
| Ingreso | Elegir Luna y G-03. Guardar un motivo. Se crea una estancia activa con su primer tramo en G-03 a 80.000 por noche. | E2e «Ingreso: Luna queda ACTIVA en G-03 a 80.000 por noche con hora del servidor y datos copiados». | Pasa. |
| Infeccioso | Marcar un caso infeccioso y enviar G-03. Devuelve 409 «Un caso infeccioso solo va a jaulas de aislamiento.». Con jaula de aislamiento acepta el ingreso. | E2e «Infeccioso: rechaza una jaula general y admite aislamiento». Vitest «Al marcar Caso infeccioso se consultan solo jaulas disponibles de aislamiento». | Pasan ambas. Durante la ruptura la prueba HTTP falló al recibir 201. |
| Jaula ocupada | Dos veterinarios confirman G-03. Se acepta una estancia y la otra respuesta es 409 «La jaula tiene un paciente.». | E2e «Jaula ocupada: dos veterinarios confirman G-03 y solo uno ingresa». Integración «Dos ingresos simultáneos en la misma jaula». | Pasa con memoria y con PostgreSQL en sus dos variantes. Sin el índice del tramo abierto falla la variante de lectura obsoleta (ruptura del orquestador). |
| Tamaño | Enviar un perro gigante a una jaula mediana. Devuelve 409 «El tamaño de la mascota supera el máximo de la jaula.». | E2e «Tamaño: rechaza perro gigante en jaula mediana». | Pasa. La ruptura produjo 201. |
| Ya hospitalizada | Volver a ingresar a Luna en otra jaula. Devuelve 409 «La mascota ya tiene una hospitalización activa.». | E2e «Ya hospitalizada: Luna no puede ingresar a otra jaula». Integración «La misma mascota en dos jaulas a la vez solo tiene una estancia activa». | Pasa con memoria y con PostgreSQL tras la corrección de la vuelta 1. |

## Casos límite y manejo de errores

| Caso | Prueba y resultado |
|---|---|
| Hora del servidor | E2e «Ingreso» compara el instante persistido con el reloj fijo y el offset de Bogotá. «Entrada inválida (hora enviada)» recibe 400. Vitest verifica la hora de la clínica con una zona distinta de la del navegador. Pasan. |
| Enlace desde atención | Vitest «El enlace precarga la mascota y envía la atención, muestra la hora de la clínica y recarga las jaulas». Pasan el formulario, la petición y el refresco de M2. |
| T020 · URL de M1 | Pasan los casos de configuración de `entorno.spec.ts` y la e2e «El detalle enlaza el ingreso a hospitalización con la mascota y la atención». Esta verifica la ruta base con barra final, ambos parámetros, los dos estados y el campo URI de OpenAPI. |
| T020 · Hospitalizar | En M1, abrir un borrador y una atención finalizada como veterinario y pulsar «Hospitalizar». Se abre la URL del detalle en la misma pestaña. Administración no ve el botón. `IngresoYAlertasDeAtencion.test.tsx` cubre los tres casos. Vitest pendiente del orquestador. |
| Atención inválida en el enlace | Vitest «El enlace con una atención no válida muestra un aviso y registra el ingreso sin atención». Pasa y comprueba que el POST omite `atencionId`. |
| Tutor copiado | E2e «Tutor congelado: un cambio posterior en M1 conserva la copia original». Pasa. |
| Tarifa congelada | E2e «Tarifa congelada: editar la tarifa de la jaula conserva el precio y la categoría del tramo» y unitaria «Tarifa congelada: el tramo insertado conserva la tarifa y los datos vigentes al ingresar». Pasan. También pasó en la corrida real anterior. |
| Jaula fuera de servicio | E2e «Estado FUERA_DE_SERVICIO rechaza el ingreso». Pasa con HTTP 409. |
| Jaula archivada y otra sede | E2e «Estado ARCHIVADA rechaza el ingreso» y «Jaula de otra sede incluida en el token responde 404». Pasan con `JAULA_NO_ENCONTRADA`. |
| Pacientes | E2e de mascota inexistente, fallecida y M1 caído. Pasan con 404, 409 y 424 y mensajes de contrato. Vitest muestra `ErrorApi.mensaje` para enlace inválido, mascota ausente y dependencia caída. |
| Rol y sede | E2e «Solo VETERINARIO y con sede activa». Pasa con 403 para rol distinto y sede ausente. Vitest verifica menú y acceso directo de veterinario, administrador y recepcionista, y recarga al cambiar de sede. |
| Validación | E2e de carácter nulo en motivo y unitarias de forma, límite, obligatoriedad y orden de validación. Pasan. |
| Ficha y selección | Vitest «Busca y elige la mascota, con tutor, documento y alertas». Pasa. |
| OpenAPI | E2e «OpenAPI publica rol, sede, ejemplos y errores». Pasa. |
| Errores del POST | Vitest muestra `ErrorApi.mensaje` para `REQUIERE_AISLAMIENTO` y `JAULA_OCUPADA`. En el segundo caso comprueba un nuevo `GET /api/jaulas` después del POST. Pasan. |
| Traducción de duplicados | Unitarias con `P2010`, `meta.code` `23505` y los mensajes reales con las claves de jaula y mascota. Pasan con `JAULA_OCUPADA` y `MASCOTA_YA_HOSPITALIZADA`. También pasan las pruebas por nombre de índice y manejo general de clave primaria. |
| Ocupación | Unitaria del filtro por clínica, sede y tramo abierto y cliente transaccional. Pasa. La integración con el mismo UUID en dos clínicas, cierre y nueva estancia pasó en la corrida real anterior. |
| Carrera con administración | Las carreras de ingreso contra cambio a fuera de servicio o archivo pasaron en la corrida real anterior. «Ingreso concurrente con editar el área y el tamaño máximo» espera con `pg_blocking_pids` y exige `JAULA_OCUPADA` y los valores iniciales. Las tres pasan con PostgreSQL; sin el bloqueo de M2-002 fallan las tres (ruptura del orquestador). |
| Versión en `guardar` | La integración directa espera `false` con una versión obsoleta y verifica que la fila siga igual. Pasa con PostgreSQL. |
| Restricciones de datos | Las integraciones de claves foráneas compuestas y `CHECK` para estados, motivo de alta, área, categoría, tarifa y periodo pasaron en la corrida real anterior. |
| SC-001 y SC-002 | E2e verifica una sola estancia y tramo en la jaula y que el caso infeccioso solo entra a aislamiento. Con PostgreSQL, las carreras de jaula y de mascota dejan siempre una sola estancia y un solo tramo abierto. Pasan. |

## Resultado de la corrida

- La corrida previa del orquestador con PostgreSQL y RabbitMQ aprobó 82 de 84. Fallaron la carrera de la misma jaula con lectura obsoleta `true` y la carrera de la misma mascota en dos jaulas. Prisma reportó las columnas de las claves en `meta.message` y la traducción anterior esperaba los nombres de los índices. [Salida de la corrida real](../../../../_orquestacion/resultado-pruebas-reales.txt)
- Corrida del orquestador tras la vuelta 1 con PostgreSQL 16 y RabbitMQ: **86 de 86**.
- Jest aprobó 523 pruebas en 47 suites y omitió 87 pruebas en 12 suites; las omitidas son las de integración, que corren con PostgreSQL.
- Supertest aprobó 328 pruebas en 12 suites. M2-012 aportó 17.
- Vitest mediante su API aprobó 145 pruebas en 16 archivos. M2-012 aportó 13.

## Comprobación manual

Abrir `/hospitalizacion/ingreso` en la sede activa. Buscar a Luna por nombre y elegirla. Comprobar tutor y alertas, seleccionar G-03 y guardar. Verificar el aviso con la hora de la clínica y la desaparición de G-03 de la lista disponible. Cambiar el selector de sede y verificar que la lista corresponda a la nueva sede. Esta comprobación se cubrió con pruebas automáticas y queda pendiente en el entorno conectado.

## Severidad

| Código | Criterio |
|---|---|
| C | Doble ingreso, caso infeccioso fuera de aislamiento o pérdida de datos de la estancia. |
| M | Bloqueo del flujo de ingreso o autorización incorrecta. |
| S | Defecto visual que conserva el flujo. |

