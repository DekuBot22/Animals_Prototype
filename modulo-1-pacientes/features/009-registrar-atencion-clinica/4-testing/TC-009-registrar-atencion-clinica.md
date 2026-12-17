### Especificación del caso de prueba: Registrar atención clínica (M1-009)
**Creado**: 2026-12-01  **Enlace a spec/plan**: [spec](../1-functional/registrar_atencion_clinica.md) · [plan](../2-technical/plan.md)  **Estado**: Integración aprobada con PostgreSQL 16 real el 8-dic-2026. RabbitMQ y pruebas manuales pendientes.

#### Resumen de la prueba

**ID del caso**: TC-009-RegistrarAtencionClinica
**Producto y versión**: M1 Pacientes (backend NestJS y frontend React) v0.1.0
**Autor**: constructor M1
**Responsable actual**: por asignar (QA)
**Prioridad**: P1 - Crítica

--------------------------------------------------------------------------------

#### Objetivos y contexto

##### Objetivo
Verificar que el veterinario abre, edita, descarta y finaliza una atención; que solo su autor la modifica; que lo finalizado no cambia; que al finalizar se congelan los precios por tamaño, la ficha toma el peso y se publica `ATENCION_FINALIZADA` en la misma transacción y con los campos del contrato; y que otras features pueden agregar reglas y efectos sin cambiar esta.

##### Referencias
| Referencia | Tipo | Ubicación |
| ------ | ------ | ------ |
| Spec de M1-009 | Especificación | [registrar_atencion_clinica.md](../1-functional/registrar_atencion_clinica.md) |
| Plan de M1-009 | Plan técnico | [plan.md](../2-technical/plan.md) |
| Contrato del evento | Contrato entre módulos | `docs/contratos-integracion.md` (raíz), copia en [evento-ATENCION_FINALIZADA.md](../2-technical/contracts/evento-ATENCION_FINALIZADA.md) |
| Implementación | Mapa del código | [implementacion.md](../3-implementation/implementacion.md) |

--------------------------------------------------------------------------------

#### Prerrequisitos y entorno

##### Limitaciones
* La integración en `test/integration/clinica/registrar-atencion-clinica.repository.spec.ts` pasó con PostgreSQL 16 real el 8-dic-2026 (6 pruebas). Se aplicó la migración `20261201000900` y pasaron el caso del índice único parcial en concurrencia y el de los CHECK. La publicación del aviso con el relevo y RabbitMQ sigue pendiente.
* Servicios e insumos de una atención los agrega M1-010 (no existe): las pruebas de M1-009 los siembran con el acceso a datos en memoria (desde M1-010 existen `POST/DELETE /api/atenciones/{id}/servicios|insumos`, y su prueba e2e agrega las líneas por la API; las de M1-009 se conservan tal cual).
* M2-010, M3-004 y M4-007 no existen: se prueba que el aviso correcto queda en el outbox y cumple el contrato, no lo que los consumidores hacen con él.
* Reloj fijo: 22:55 del 1 de dic de 2026 en Bogotá (sin dependencia de la hora real).
* Rendimiento (NFR-002) medido en el cierre 2.

##### Precondiciones
* **Automático**: Node 22; `npm test`, `npm run test:e2e`, y en `frontend/` `npm test`.
* **Manual**: M0 en `localhost:3000`, M1 en `localhost:3001` con PostgreSQL y migraciones aplicadas, RabbitMQ; un VETERINARIO con sede, una mascota activa y un servicio con precio por tamaño.

--------------------------------------------------------------------------------

#### Flujo de ejecución

| Escenario de la spec | Prueba automática | Resultado |
|---|---|---|
| US1 Desde la sala de espera | e2e «Desde la sala de espera…» | Pasa |
| US1 Finalizar (precio por tamaño, aviso) | e2e «Finalizar…», «Precio por tamaño (T010 de M1-002)»; contrato (11) | Pasa |
| US1 Sin servicios | e2e «Sin servicios…» | Pasa |
| US1 Peso actualizado (T027 de M1-004) | e2e «Peso actualizado…» y «sin peso… la ficha no se toca» | Pasa |
| US2 Otro veterinario / Finalizada / Descartar / Mis borradores | e2e de la Historia 2 | Pasa |
| US3 Urgencia / Evolución sin hospitalización / Mascota fallecida (T016 de M1-005) | e2e de la Historia 3 | Pasa |
| Casos límite (cita única, borradores sin vencer, rangos del examen, sin cita, extensiones) | e2e «Casos límite» y unitarias del dominio | Pasa |
| T020 de M1-002 (precio cambiado antes de finalizar) | e2e «Atención en borrador…» | Pasa |
| NFR-001 atomicidad (outbox falla → nada cambia) y SC-001 (un solo aviso en carrera) | e2e | Pasa |
| Seguridad (roles, sede, otra clínica), validación, OpenAPI | e2e «Validación, permisos y aislamiento» y «OpenAPI y contrato» | Pasa |
| Contrato `ATENCION_FINALIZADA` | `test/contract/atencion-finalizada.publicacion.spec.ts`: lee la raíz, 37 campos con rutas anidadas, sobre igual al ejemplo, copia de la feature igual a la raíz, la comprobación detecta desvíos | Pasa |
| Pantalla | Vitest (17): permisos, lista vacía/con datos/con error, apertura, evolución sin hospitalización, guardar, finalizar, sin servicios, conflicto de versión, solo lectura | Pasa |
| Integración con PostgreSQL | pruebas de integración y rendimiento | Véanse las corridas del 8 y el 17 de diciembre |

**Reglas críticas verificadas rompiéndolas** (se rompió, la prueba falló, se restauró): quitar la comprobación del autor (falló «Otro veterinario…»); resolver el precio con otro tamaño (fallaron «Finalizar…» y «Precio por tamaño…»); cambiar la cantidad del aviso a número (fallaron 5 del contrato).

##### Pasos manuales pendientes

| Paso | Acción | Datos | Resultado esperado | Pasa/Falla |
|:---:|---|---|---|:---:|
| 1 | Aplicar la migración y abrir dos atenciones con la misma cita a la vez | misma `citaId` | una se crea y la otra responde 409 `CITA_YA_TIENE_ATENCION` | El índice único parcial pasó con PostgreSQL 16 real el 8-dic-2026. Falta ejecutar el paso manual por HTTP. |
| 2 | Abrir una atención, agregar un servicio (por SQL o con M1-010) y finalizar | perro grande, precio por tamaño | `precio_base` congelado con el de GRANDE; fila en `outbox_evento` con `pacientes.atencion.finalizada` | [ ] |
| 3 | Con RabbitMQ, comprobar que el relevo publica y las colas de M2, M3 y M4 reciben el aviso | exchange `veterinaria.events` | un mensaje por atención | [ ] |
| 4 | Forzar un fallo al escribir en el outbox | revocar permiso de `outbox_evento` | la atención sigue en borrador | [ ] |
| 5 | Pantalla: abrir `/atenciones?mascotaId=…&citaId=…`, guardar, finalizar | veterinario | borrador guardado; sin servicios muestra el aviso | [ ] |
| 6 | Medir guardar borrador p95 < 300 ms y finalizar p95 < 500 ms | carga | dentro de los límites | [ ] |

--------------------------------------------------------------------------------

#### Resultado de la última corrida

Backend: `npm test` 922 pasan, 95 omitidas (integración), 52 de 62 suites; `npm run test:e2e` 366 de 366 (41 nuevas); `npm run lint`, `npm run typecheck`, `npm run build` y `prettier --check` limpios. Frontend: `npm test` 164 de 164 (17 nuevas) y `npm run build` en verde. Los números salen de la salida de Jest y Vitest.

<!-- // Feature M1-009 -->
#### Cierre 2 (17-dic-2026): rendimiento sobre PostgreSQL

La fila 6 de los pasos manuales («Medir guardar borrador p95 < 300 ms y finalizar p95 < 500 ms») queda cubierta por una prueba automática: `test/integration/clinica/registrar-atencion-clinica.rendimiento.spec.ts` (2 pruebas, con la transacción y el outbox reales). Guardar un borrador: p95 de 18,3 ms (límite 300 ms). Finalizar una atención con un servicio y una vacuna: p95 de 40,1 ms (límite 500 ms). La prueba pasa con PostgreSQL real (`pruebas-reales.ps1`, 17-dic-2026: 137 de 141, 4 omitidas). El orquestador decide la marca `[x]`.
