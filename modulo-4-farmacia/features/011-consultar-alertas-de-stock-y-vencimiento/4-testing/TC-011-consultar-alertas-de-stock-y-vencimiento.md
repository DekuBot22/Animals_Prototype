<!-- Feature M4-011 -->
### Especificación del caso de prueba · Consultar alertas de stock y vencimiento

**Creado** 2026-12-08 · **Estado** Integración aprobada con PostgreSQL 16 real el 8-dic-2026

#### Resumen de la prueba

**ID** TC-011-ConsultarAlertasDeStockYVencimiento  
**Producto y versión** M4 Farmacia e Inventario 0.1.0  
**Autor** Constructor M4  
**Responsable** Por asignar (QA)  
**Prioridad** P1 para la consulta y P3 para la configuración

#### Objetivos y contexto

Comprobar que el auxiliar ve las alertas y el total de su sede, que puede dar de baja un lote vencido y que el administrador puede cambiar los días de aviso de la clínica. [Especificación](../1-functional/consultar_alertas_de_stock_y_vencimiento.md) · [Plan](../2-technical/plan.md) · [Implementación](../3-implementation/implementacion.md)

#### Prerrequisitos y entorno

Las pruebas e2e crean una clínica con dos sedes, un auxiliar, un administrador y productos de catálogo. Fijan el reloj en `2026-12-04T15:30:00Z`, el 4 de diciembre a las 10:30 en Bogotá. Los cambios de inventario usan los casos de uso reales con acceso a datos en memoria. En Vitest, fetch simula las respuestas de la API. Para la integración se requiere PostgreSQL con las migraciones aplicadas y `TEST_DATABASE_URL` de pruebas.

#### Flujo de ejecución y resultados

Los nombres de Jest se refieren a `test/e2e/consultar-alertas-de-stock-y-vencimiento.e2e-spec.ts`, salvo cuando se indica prueba unitaria o integración. Las pruebas de interfaz están en `ConsultarAlertasDeStockYVencimientoPage.test.tsx` e `IndicadorDeAlertas.test.tsx`.

| ID | Preparación y acción | Resultado esperado | Prueba ejecutada | Resultado |
| --- | --- | --- | --- | --- |
| US1-1 Bajo mínimo | Amoxicilina con mínimo 50 y disponible 30. Consultar Alertas. | «Stock bajo», 30 de 50. | Jest «Escenario «Bajo mínimo»» y Vitest «lista los cuatro tipos de la sede activa». | Pasa |
| US1-2 Negativo | Lote técnico con saldo −2. Consultar Alertas. | «Existencia negativa», lote `SIN-LOTE`, −2. | Jest «Escenario «Negativo»» y Vitest «lista los cuatro tipos de la sede activa». | Pasa |
| US1-3 Por vencer | Lote con saldo positivo que vence en 40 días y aviso de 60. Consultar Alertas. | «Por vencer», faltan 40 días. | Jest «Escenario «Por vencer»» y Vitest «lista los cuatro tipos de la sede activa». | Pasa |
| US1-4 Vencido | Lote vencido con 5 unidades. Elegir «Dar de baja» y guardar. | Abre M4-005 con un descuento de 5 por vencimiento. Después de guardarlo desaparece la alerta. | Jest «Escenario «Vencido»» y Vitest «Dar de baja abre la ventana de ajuste de M4-005». | Pasa |
| US2-1 Días | Con aviso de 60, un administrador cambia a 90. Volver a consultar. | Entran los lotes a 61 y 90 días. El de 91 queda fuera. | Jest «Escenario «Días»» y Vitest «el administrador ve los días vigentes». | Pasa |
| CL-1 Corrección | Ajustar un lote de −3 a 0 y luego registrar una entrada que supera el mínimo. | La alerta negativa desaparece con el ajuste y la de mínimo con la entrada. | Jest «las alertas no se guardan y desaparecen solas al corregir su causa». | Pasa |
| CL-2 Indicador | Consultar alerta y resumen en la sede activa y cambiar de sede. | El total coincide con la lista y el menú se actualiza sin recargar. | Jest «el indicador del menú (resumen) muestra el total» y Vitest «al cambiar de sede se pone al día sin recargar». | Pasa |

#### Casos límite y requisitos transversales

| Requisito | Evidencia | Resultado |
| --- | --- | --- |
| BR-001, vigencia en el día de vencimiento | Unitarias del servicio con el mismo instante en Bogotá y Tokio. «exactamente en 60 días» verifica hoy, 60, 61 y ayer. Vitest «Vence hoy» verifica la fecha civil. | Pasa |
| FR-001, filtro, aislamiento y archivados | Jest «filtro por tipo», «aislamiento por sede», «aislamiento por clínica» y «un producto archivado no genera «Stock bajo»». Vitest comprueba respuestas tardías y que el ajuste sigue cerrado al regresar a la sede original; integración «T006 aislamiento: lotes, mínimos y productos de otra clínica o de otra sede no generan alertas» | Pasa con PostgreSQL 16 real el 8-dic-2026. La integración verificó aislamiento y archivados. Vitest verificó las respuestas tardías. |
| FR-003, permisos, rango y concurrencia | Jest «roles: solo ADMIN_CLINICA», «validación: 1 y 365 se aceptan» y «versión: sin la versión leída». Vitest «VERSION_EN_CONFLICTO»; integración «configuración: crea con versión 1, rechaza la creación repetida (carrera), actualiza solo con la versión actual y respeta el CHECK de 1 a 365» | Pasa con PostgreSQL 16 real el 8-dic-2026. La integración verificó las restricciones, los conflictos al crear y el control de versión. Los permisos se verificaron con dobles. |
| SC-001, lotes en negativo | Jest «todo insumo aplicado que deja un lote negativo» (M4-007), «toda venta que deja un lote negativo», «No alcanza» y «Solo vencidos» (M4-010). Verifican las alertas devueltas para el lote ordinario o técnico con su saldo. | Pasa con consumidores reales y canal simulado. |
| NFR-001, selección de stock bajo | Unitaria «stock bajo: una consulta agregada por clínica y sede devuelve solo candidatos y sus lotes» e integración «stock bajo: los candidatos SQL coinciden con el dominio para ayer, hoy, negativos, archivado, mínimo cero e igualdad». | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| NFR-001, p95 inferior a 400 ms con 3.000 productos | integración «NFR-001: con 3.000 productos (la mitad con mínimo) y 6.000 lotes, las alertas y el resumen responden con p95 < 400 ms» | Pasa con PostgreSQL 16 real el 8-dic-2026. |

Las rupturas del límite de 60 días, el filtro de vencidos y el cambio de 60 a 90 provocaron un fallo cada una. Las pruebas pasaron con el código restaurado. [Detalle de las rupturas](../3-implementation/implementacion.md#pruebas-y-rupturas-verificadas)

En la auditoría, excluir el día de vencimiento de la suma SQL provocó un fallo en la unitaria del adaptador. La consulta restaurada volvió a pasar la prueba.

#### Totales de la corrida final

**Jest · `npm test -- --maxWorkers=2`**

```text
Test Suites: 13 skipped, 59 passed, 59 of 72 total
Tests:       110 skipped, 852 passed, 962 total
```

**Jest e2e · `npm run test:e2e -- --maxWorkers=2`**

```text
Test Suites: 14 passed, 14 total
Tests:       323 passed, 323 total
```

**Vitest · API con la configuración del proyecto**

```text
 Test Files  16 passed (16)
      Tests  143 passed (143)
```

#### Severidad de defectos

| Severidad | Código | Impacto |
| --- | --- | --- |
| Crítica | C | Una clínica puede ver datos de otra o el auxiliar no puede consultar alertas de su sede. |
| Mayor | M | Una alerta se clasifica mal, falta un lote negativo o el cambio de días no surte efecto. |
| Menor | S | Hay un defecto de presentación que permite completar la consulta y actuar sobre el lote. |
