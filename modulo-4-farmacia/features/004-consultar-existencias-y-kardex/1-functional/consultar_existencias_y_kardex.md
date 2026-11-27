# Especificación de funcionalidad: Consultar existencias y kardex

**Creado**: 2026-11-26  
**Feature**: M4-004 · **Módulo**: M4 · Farmacia e Inventario · **Fase global**: 1  
**Caso de uso del diagrama**: «Consultar existencias y kardex» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Auxiliar de farmacia  
**Pantalla**: Existencias y kardex  
**Depende de**: [M4-003 Registrar entrada de mercancía](../../003-registrar-entrada-de-mercancia/1-functional/registrar_entrada_de_mercancia.md)  

## Resumen

El auxiliar consulta las existencias de su sede por producto y por lote (con vencimientos) y el kardex de un producto: cada entrada, salida y ajuste con su origen y el saldo resultante. Desde aquí se registra un ajuste (M4-005).

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El auxiliar consulta existencias (Prioridad: P1)

Como auxiliar de farmacia, quiero ver cuánto hay de cada producto y en qué lotes, para atender y planear compras.

**Por qué esta prioridad**: Es la vista diaria del inventario.

**Prueba independiente**: Se puede registrar una entrada y verla reflejada en las existencias.

**Escenarios de aceptación**:

1. **Escenario**: Existencias
   - **Dado** amoxicilina con dos lotes en la sede
   - **Cuando** se consulta
   - **Entonces** se ve la existencia disponible (la suma de los lotes no vencidos), el mínimo y cada lote con su vencimiento en orden FEFO

2. **Escenario**: Negativa
   - **Dado** un lote con −3
   - **Cuando** se consulta
   - **Entonces** aparece en rojo con la indicación de ajustar y resta de la existencia disponible

3. **Escenario**: Vencido
   - **Dado** un producto con un lote vencido con existencia
   - **Cuando** se consulta
   - **Entonces** el lote vencido se lista aparte, señalado, y no suma a la existencia disponible

---

### Historia de usuario 2 - El auxiliar consulta el kardex (Prioridad: P1)

Como auxiliar, quiero ver el kardex de un producto, para explicar cada cambio de existencia.

**Por qué esta prioridad**: La trazabilidad de medicamentos y vacunas es obligatoria.

**Prueba independiente**: Se puede filtrar el kardex de un producto por fechas y lote.

**Escenarios de aceptación**:

1. **Escenario**: Kardex
   - **Dado** entradas, salidas por atención y una dispensación
   - **Cuando** se consulta el kardex del mes
   - **Entonces** se ven los movimientos en orden con tipo, origen (por ejemplo RX-000045), cantidad y saldo del lote

---

### Casos límite

- La existencia disponible de la sede suma los lotes no vencidos, incluidos los negativos y el lote técnico «sin lote»; los vencidos se muestran aparte y no suman.
- Una consulta de kardex abarca como máximo un año.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE listar las existencias de la sede activa por producto, con stock mínimo, existencia disponible (suma de lotes no vencidos, incluidos los negativos y el lote técnico «sin lote») y lotes en orden FEFO, filtrables por texto, categoría y bajo mínimo; los lotes vencidos se listan aparte y no suman.
- **FR-002**: El sistema DEBE mostrar el kardex de un producto en la sede por rango de fechas y lote, con tipo, origen, cantidad, saldo, usuario y hora.
- **FR-003**: El sistema DEBE señalar lotes negativos y vencidos.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Existencia disponible**: Suma de los lotes no vencidos de un producto en una sede, incluidos los negativos y el lote técnico «sin lote»; los lotes vencidos se listan aparte y no suman.
- **Kardex**: Historial de movimientos.

### Reglas de negocio

- **BR-001**: Las salidas toman primero el lote que vence antes (FEFO).

## Requisitos no funcionales

- **NFR-001**: Rendimiento: la consulta de existencias responde de forma ágil aunque el catálogo sea grande.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El saldo de cada lote es igual a la suma de sus movimientos (prueba de integración).
