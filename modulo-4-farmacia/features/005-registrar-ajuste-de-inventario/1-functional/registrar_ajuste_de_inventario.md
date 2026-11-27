# Especificación de funcionalidad: Registrar ajuste de inventario

**Creado**: 2026-11-26  
**Feature**: M4-005 · **Módulo**: M4 · Farmacia e Inventario · **Fase global**: 1  
**Caso de uso del diagrama**: «Registrar ajuste de inventario» · **Tipo**: Extensión «extend» de otro caso de uso (solo cuando se cumple su condición)  
**Extiende «extend» a**: [M4-004 Consultar existencias y kardex](../../004-consultar-existencias-y-kardex/1-functional/consultar_existencias_y_kardex.md)  
**Actores**: Auxiliar de farmacia  
**Pantalla**: Existencias · Ajustar  
**Depende de**: [M4-004 Consultar existencias y kardex](../../004-consultar-existencias-y-kardex/1-functional/consultar_existencias_y_kardex.md)  

## Resumen

Extiende las existencias cuando lo físico no coincide con el sistema o hay que dar de baja: registra un ajuste positivo o negativo de un lote (o un conteo físico, que calcula la diferencia) con motivo obligatorio; queda en el kardex.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El auxiliar ajusta el inventario (Prioridad: P1)

Como auxiliar de farmacia, quiero corregir la existencia de un lote con un motivo, para que el sistema refleje lo que hay en el estante.

**Por qué esta prioridad**: Los hechos que no se rechazan (salidas sin existencia) se corrigen con ajustes.

**Prueba independiente**: Se puede registrar un conteo y ver el ajuste en el kardex.

**Escenarios de aceptación**:

1. **Escenario**: Conteo
   - **Dado** un lote con 10 en el sistema
   - **Cuando** se cuenta 8 en el estante
   - **Entonces** se registra un ajuste negativo de 2 con motivo conteo físico

2. **Escenario**: Baja por vencimiento
   - **Dado** un lote vencido con 5 unidades
   - **Cuando** se dan de baja
   - **Entonces** queda en 0 con motivo vencimiento

3. **Escenario**: Corrige negativo
   - **Dado** un lote en −3 tras una venta
   - **Cuando** se ajusta +3 con motivo corrección
   - **Entonces** queda en 0 y la alerta desaparece

4. **Escenario**: Excede
   - **Dado** un lote con 2
   - **Cuando** se intenta un ajuste negativo de 5
   - **Entonces** se rechaza con el aviso «Un ajuste negativo no puede dejar el lote por debajo de cero»

5. **Escenario**: Daño
   - **Dado** un lote con 10 unidades de las que 2 se dañaron
   - **Cuando** se registra un ajuste negativo de 2 con motivo daño
   - **Entonces** el lote queda en 8 y el kardex muestra el ajuste con el motivo daño

---

### Casos límite

- Un ajuste no se edita ni se borra: se compensa con otro.
- El motivo otro exige observación.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE registrar ajustes de un lote de la sede activa: positivo o negativo con cantidad > 0, o conteo físico que calcula la diferencia.
- **FR-002**: El sistema DEBE exigir motivo (conteo físico, vencimiento, daño, pérdida, devolución del cliente, corrección, otro) y observación si es otro.
- **FR-003**: El sistema NO DEBE permitir que un ajuste negativo deje un lote con existencia positiva por debajo de cero.
- **FR-004**: El sistema DEBE registrar el movimiento ajuste positivo o ajuste negativo en el kardex.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Ajuste de inventario**: Corrección con motivo y responsable.

### Reglas de negocio

- **BR-001**: Todo ajuste lleva motivo y queda en el kardex.

## Requisitos no funcionales

- **NFR-001**: Auditoría completa.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de los ajustes queda en el kardex con su motivo.
