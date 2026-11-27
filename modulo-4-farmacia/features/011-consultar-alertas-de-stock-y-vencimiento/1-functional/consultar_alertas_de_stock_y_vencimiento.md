# Especificación de funcionalidad: Consultar alertas de stock y vencimiento

**Creado**: 2026-11-26  
**Feature**: M4-011 · **Módulo**: M4 · Farmacia e Inventario · **Fase global**: 3  
**Caso de uso del diagrama**: «Consultar alertas de stock y vencimiento» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Auxiliar de farmacia  
**Pantalla**: Alertas  
**Depende de**: [M4-004 Consultar existencias y kardex](../../004-consultar-existencias-y-kardex/1-functional/consultar_existencias_y_kardex.md), [M4-002 Gestionar productos](../../002-gestionar-productos/1-functional/gestionar_productos.md)  

## Resumen

El auxiliar ve las alertas de su sede: productos bajo el mínimo, lotes con existencia negativa, lotes por vencer (según los días configurados) y lotes vencidos con existencia. Las alertas se calculan en el momento a partir de existencias y lotes; desde aquí se ajusta (M4-005) o se pide una orden (M4-012).

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El auxiliar atiende las alertas (Prioridad: P1)

Como auxiliar de farmacia, quiero ver qué falta, qué está negativo y qué se vence, para actuar antes de que sea un problema.

**Por qué esta prioridad**: Un medicamento agotado o vencido afecta la atención.

**Prueba independiente**: Se puede bajar una existencia del mínimo y ver la alerta.

**Escenarios de aceptación**:

1. **Escenario**: Bajo mínimo
   - **Dado** amoxicilina con mínimo 50 y existencia disponible 30
   - **Cuando** se consultan las alertas
   - **Entonces** aparece «Stock bajo» con 30 de 50

2. **Escenario**: Negativo
   - **Dado** el lote técnico en −2
   - **Cuando** se consultan
   - **Entonces** aparece «Existencia negativa»

3. **Escenario**: Por vencer
   - **Dado** un lote que vence en 40 días y aviso a 60 días
   - **Cuando** se consultan
   - **Entonces** aparece «Por vencer» con 40 días

4. **Escenario**: Vencido
   - **Dado** un lote vencido con 5 unidades
   - **Cuando** se consultan
   - **Entonces** aparece «Vencido» con la acción de dar de baja

---

### Historia de usuario 2 - El administrador ajusta los días de aviso (Prioridad: P3)

Como administrador, quiero definir con cuántos días de anticipación se avisa un vencimiento, para ajustarlo a la rotación de la clínica.

**Por qué esta prioridad**: Cada clínica rota distinto.

**Prueba independiente**: Se puede cambiar a 90 días y ver más lotes por vencer.

**Escenarios de aceptación**:

1. **Escenario**: Días
   - **Dado** aviso a 60 días
   - **Cuando** se cambia a 90
   - **Entonces** los lotes que vencen en 61 a 90 días aparecen como «Por vencer»

---

### Casos límite

- Las alertas no se guardan: desaparecen solas cuando se corrige su causa.
- El indicador del menú muestra el total de alertas de la sede.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE calcular para la sede activa: «Stock bajo» (existencia disponible < mínimo), «Existencia negativa» (lote < 0), «Por vencer» (lote con existencia que vence dentro de los días de aviso) y «Vencido» (lote vencido con existencia).
- **FR-002**: El sistema DEBE ofrecer el resumen por tipo para el indicador del menú.
- **FR-003**: El sistema DEBE permitir al administrador de clínica configurar los días de aviso (1 a 365; por defecto 60).

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Alerta**: Situación del inventario que requiere acción.

### Reglas de negocio

- **BR-001**: Las alertas usan la fecha local de la clínica.

## Requisitos no funcionales

- **NFR-001**: Rendimiento: las alertas se calculan y se muestran de forma ágil aunque el catálogo sea grande.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de los lotes negativos aparece como alerta.
