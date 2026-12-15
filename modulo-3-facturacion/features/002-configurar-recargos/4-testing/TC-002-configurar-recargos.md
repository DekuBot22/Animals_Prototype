<!-- Feature M3-002 -->
<!-- Feature M3-003 -->
# Casos de prueba de Recargos nocturno y festivo

**TC-002-configurar-recargos** · 14 de diciembre de 2026 · Animals Prototype, Facturación y Caja 0.1.0 · Autor Codex · Revisión de Orquestación · P1 para configuración y P3 para simulación.

**Estado** En revisión. En M3 pasaron 335 pruebas de Jest de 371, con 36 omitidas, y 136 de 136 e2e. El orquestador verificó el 14-dic-2026 la integración con PostgreSQL 16 (M3: 35 de 35; esta suite: 5 de 5) y la pantalla con Vitest (54 de 54).

## Objetivo y referencias

Verificar la configuración aislada por clínica, el porcentaje que corresponde al inicio de la atención y la simulación sin efectos. Véanse la [especificación](../1-functional/configurar_recargos.md), el [plan](../2-technical/plan.md) y la [implementación](../3-implementation/implementacion.md).

## Prerrequisitos y entorno

Las pruebas e2e levantan la aplicación completa con accesos en memoria, una clínica independiente por caso y un token de administrador sin sede activa. Se usa Bogotá salvo indicación contraria. El doble del calendario marca el 25 de diciembre de 2026. En producción se consulta el calendario de M3-003. Cada caso parte sin reglas y las crea por PUT en `/admin/recargos/{tipo}`. La simulación consulta `/admin/recargos/simulacion`.

Las referencias a e2e y unitarias corresponden a `test/e2e/configurar-recargos.e2e-spec.ts` y `test/unit/configuracion/configurar-recargos.service.spec.ts`. Como M3-004 está pendiente, el servicio y la simulación sustituyen al registro de cargos.

## Flujos de aceptación

| Caso | Pasos y datos | Resultado esperado | Prueba y resultado |
|---|---|---|---|
| US1.1 Nocturno | Crear nocturno del 30 % de 19:00 a 07:00 para consulta y urgencia. Calcular una urgencia a las 22:55. | NOCTURNO, 30.00 %. | E2E «Nocturno», pasa. |
| US1.2 Ambos | Crear nocturno del 30 % y festivo del 25 %. Consultar urgencia a las 23:00 del 25 de diciembre. Subir el festivo al 30,01 % y repetir a las 23:00 y a medianoche. | Primero gana NOCTURNO, luego FESTIVO y el día 26 vuelve a ganar NOCTURNO. Nunca se suman. | E2E «Ambos», pasa. |
| US1.3 Categoría excluida | Limitar la regla a urgencias. Consultar vacunación a las 23:00. | Servicio sin resultado y simulación con tipo nulo y 0.00 %. | E2E «Categoría excluida», pasa. |
| US1.4 Horas inválidas | Guardar inicio y fin a las 19:00. Volver a listar. | 400 RECARGO_INVALIDO con el texto del plan y listado vacío. | E2E «Horas inválidas», pasa. |
| US1.5 Desactivar | Calcular el 30 %, desactivar con versión 1 y repetir. | El nuevo cálculo no aplica. El resultado anterior conserva el 30 %. | E2E «Desactivar», pasa. Falta comprobar cargos almacenados. |
| US2.1 Simulación | Simular consulta el martes 22 de diciembre a las 06:30. Comparar el listado y observar las escrituras. | NOCTURNO, 30.00 %, sin creación ni actualización. | E2E «Simulación», pasa. |

## Límites, controles y errores

### Revisión de M3-003

El servicio reutiliza el formateador de cada zona y consulta el calendario de M3-003. Las dos unitarias de horario pasaron y fallaron con las rupturas indicadas. Los resultados anteriores de Vitest corresponden a la pantalla previa al cambio de accesibilidad.

| Caso | Acción | Resultado esperado | Prueba y resultado |
|---|---|---|---|
| Sábado local | Activar domingos sin festivos y simular el 20 de diciembre de 2026 a las 04:30 UTC. | En Bogotá aún es sábado a las 23:30, sin recargo. | Unitaria «El sábado a las 23:30», pasa. Falla al usar el día UTC. |
| Medianoche local | Activar la franja 00:00–01:00 y simular el mismo día a las 05:30 UTC. | A las 00:30 de Bogotá se aplica NOCTURNO al 30 %. | Unitaria «Medianoche local en ciclo h23», pasa. Falla con h24. |
| Categorías | Provocar un error de categorías en el formulario nocturno. | El grupo tiene el nombre «Categorías de servicio», estado inválido y descripción del error. | `ConfigurarRecargosPage.test.tsx`, «DATOS_INVALIDOS marca el campo indicado y conserva la edición». Pasa en Vitest: el orquestador corrió el frontend completo con M3-003, 61 de 61. |

### Controles de la entrega original

| Caso | Acción | Resultado esperado | Prueba y resultado |
|---|---|---|---|
| T022 | Enviar PRODUCTO y ESTANCIA. | 400 antes de invocar el servicio. | E2E «Simulación rechaza», pasa. |
| T023 | Evaluar 06:59, 07:00, 18:59 y 19:00. Probar también 00:00, 23:59 y una franja sin cruce. | Aplican 06:59, 19:00, 00:00 y 23:59. La franja simple excluye su fin. | Unitarias «Cruce de medianoche» y «Horario sin cruce», pasan. |
| T024 | Cambiar de 30 a 12,45 % y volver a consultar. | Se conserva el resultado previo. | Unitaria «Control de versión», pasa para el servicio. Persistencia del cargo pendiente. |
| BR-001 | Comparar con festivo de 25, 30 y 30,01 % en ambos órdenes. Simular antes y después de crear una regla activa de 0 %. | Gana nocturno, nocturno y festivo, respectivamente. El cero mantiene el tipo. | Unitarias «Regla del mayor» y «Acepta todas las categorías» y e2e «El cero activo», pasan. |
| SC-001 y SC-002 | Recorrer cada minuto de un festivo con ambas reglas. | 1.440 aciertos y cero sumas. | Unitaria «SC-001 y SC-002», pasa en la calculadora. |
| NFR-001 | Comparar el lunes 02:00 UTC con el domingo 21:00 de Bogotá y variar la opción de domingos. Cambiar el token de Bogotá a Madrid. | El día y la hora siguen la zona indicada. | Unitaria «NFR-001 y domingo local» y e2e «NFR-001 la simulación», pasan. |
| Fecha histórica | Simular en Bogotá el 1 de enero de 1890 a las 04:00 UTC. | El inicio local cae en la franja nocturna del día anterior. | E2E «Usa la hora local», devolvía 422 y pasa con 200 tras corregir la conversión. |
| Transacción | Consultar con y sin transacción y comprobar la fecha del calendario. | Con transacción se reutiliza en ambos accesos. Sin ella se abre una. | Unitaria «La misma transacción del inbox», pasa. |
| Transacción en PostgreSQL | Crear una regla y calcular antes de confirmar. Revertir la transacción y listar. | El cálculo observa el 30 % y el listado posterior queda vacío. | Integración «El servicio lee la regla aún sin confirmar», pasa con PostgreSQL. |
| FR-002 | Enviar tipos o campos inválidos, categorías vacías, repetidas o ajenas, horas mal formadas y porcentajes fuera de rango o escala. | 400 con DATOS_INVALIDOS, RECARGO_INVALIDO o PORCENTAJE_INVALIDO según la causa. | E2E «Datos inválidos», «Categorías vacías» y «Porcentaje inválido», pasan. |
| Autorización y versión | Consultar sin token, con cajero y con otra clínica. Guardar con versión ausente o incorrecta. | 401, 403, aislamiento y 409 según el caso. | E2E «Exige autenticación», «Lista sin siembra», «Versión sin fila» y «OpenAPI», pasan. |
| Persistencia | Aplicar las migraciones en PostgreSQL de pruebas con TEST_DATABASE_URL. Usar dos clínicas y dos usuarios, consultar horas y hacer dos PUT concurrentes al crear y editar. | Aislamiento, auditoría de la base, simulación sin escritura y una respuesta 200 y otra 409 por carrera. | `test/integration/configuracion/configurar-recargos.repository.spec.ts`, pasa con PostgreSQL (5 de 5). |
| Pantalla | Abrir la ruta, crear festivo, editar nocturno en conflicto, provocar errores de campo y carga, simular y abrir como cajero. | Recarga de versión, error asociado al campo, reintento, desplazamiento local y acceso restringido. | `ConfigurarRecargosPage.test.tsx`, pasa en Vitest. |

Las cuatro [rupturas controladas](../3-implementation/implementacion.md#rupturas-controladas) detectaron el defecto. El orquestador corrió la ruptura de la recarga de pantalla en Vitest y falló «Conflicto de versión recarga y usa la nueva versión al desactivar». También corrió la de versión en PostgreSQL: falló «Dos PUT simultáneos al editar».

**Severidad crítica** Fuga entre clínicas o modificación de cargos anteriores. **Mayor** Porcentaje equivocado, suma de recargos o pérdida de una edición. **Menor** Defecto visual que permite terminar el flujo.
