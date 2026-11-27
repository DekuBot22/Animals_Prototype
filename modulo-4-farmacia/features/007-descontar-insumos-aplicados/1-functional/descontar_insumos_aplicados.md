# Especificación de funcionalidad: Descontar insumos aplicados

**Creado**: 2026-11-26  
**Feature**: M4-007 · **Módulo**: M4 · Farmacia e Inventario · **Fase global**: 2  
**Caso de uso del diagrama**: «Descontar insumos aplicados» · **Tipo**: Reacción a un aviso de otro módulo (sin pantalla)  
**Actores**: «módulo» M1 Pacientes  
**Depende de**: [M4-003 Registrar entrada de mercancía](../../003-registrar-entrada-de-mercancia/1-functional/registrar_entrada_de_mercancia.md)  

## Resumen

Al recibir el aviso de atención finalizada, descuenta cada insumo del lote que eligió el veterinario (facturable o no). Si la existencia no alcanza, el descuento se registra igual (el hecho ocurrió) y el lote queda negativo para ajustarlo.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - Lo usado en consulta sale del inventario (Prioridad: P1)

Como auxiliar de farmacia, quiero que lo que usa el veterinario se descuente solo, para que la existencia sea real.

**Por qué esta prioridad**: Sin esto el inventario se descuadra cada día.

**Prueba independiente**: Se puede enviar el aviso de atención finalizada de ejemplo y ver la salida en el kardex.

**Escenarios de aceptación**:

1. **Escenario**: Descuento
   - **Dado** el lote L2309A con 10 ampollas
   - **Cuando** llega una atención con 1 ampolla de ese lote
   - **Entonces** el lote queda en 9 con una salida por atención

2. **Escenario**: Sin existencia
   - **Dado** un lote con 0
   - **Cuando** llega una atención que usó 1
   - **Entonces** el lote queda en −1 y aparece la alerta «Existencia negativa»

3. **Escenario**: No facturable
   - **Dado** gasas que no se cobran aparte
   - **Cuando** llega el aviso
   - **Entonces** también se descuentan

4. **Escenario**: Sin insumos
   - **Dada** una atención sin insumos
   - **Cuando** llega el aviso
   - **Entonces** se registra como procesado sin efecto

5. **Escenario**: Lote desconocido
   - **Dado** un lote que no es de ese producto o de esa sede
   - **Cuando** llega el aviso
   - **Entonces** no se descuenta nada y queda para revisión manual del administrador de clínica

6. **Escenario**: Reenvío
   - **Dada** la misma atención
   - **Cuando** llega otra vez
   - **Entonces** no se descuenta dos veces

---

### Casos límite

- El lote lo eligió el veterinario (M1-010); M4 no lo cambia.
- Un lote vencido usado igual se descuenta (hecho) y queda en el kardex.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE atender cada aviso de atención finalizada.
- **FR-002**: El sistema DEBE registrar la salida de cada insumo en el lote indicado, aunque la existencia quede negativa.
- **FR-003**: El sistema DEBE enviar a revisión manual el aviso cuyo lote no pertenece al producto o a la sede.
- **FR-004**: El procesamiento DEBE ser idempotente por línea.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Salida por atención**: Movimiento de inventario originado en una atención.

### Reglas de negocio

- **BR-001**: Los hechos no se rechazan: se registran y se alerta (regla 6).

### Integración con otros módulos

- **Reacciona** al aviso de atención finalizada, que envía M1-009 (Registrar atención clínica).

## Requisitos no funcionales

- **NFR-001**: El aviso se procesa de inmediato, sin que nadie tenga que esperar.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de los insumos de atenciones finalizadas sale del inventario.
