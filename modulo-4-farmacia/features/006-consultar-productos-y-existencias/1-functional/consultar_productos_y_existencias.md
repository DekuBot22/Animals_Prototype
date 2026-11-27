# Especificación de funcionalidad: Consultar productos y existencias

**Creado**: 2026-11-26  
**Feature**: M4-006 · **Módulo**: M4 · Farmacia e Inventario · **Fase global**: 1  
**Caso de uso del diagrama**: «Consultar productos y existencias» · **Tipo**: Consulta que este módulo ofrece a otros módulos  
**Actores**: «módulo» M1 Pacientes, «módulo» M3 Facturación  
**Depende de**: [M4-004 Consultar existencias y kardex](../../004-consultar-existencias-y-kardex/1-functional/consultar_existencias_y_kardex.md)  

## Resumen

Servicio de solo lectura con los productos activos, su precio base, su categoría de impuesto y su existencia en la sede con los lotes vigentes en orden FEFO. Lo usan M1 al registrar insumos y recetas, M3 en la venta de mostrador y las pantallas de M4.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - Otros módulos consultan productos y lotes (Prioridad: P1)

Como módulo de la plataforma, quiero consultar productos con su precio y sus lotes en la sede, para registrar insumos y vender sin copiar el catálogo.

**Por qué esta prioridad**: M4 es el dueño del precio y de la existencia.

**Prueba independiente**: Se puede consultar un producto por nombre indicando la sede y comparar la respuesta con el contrato acordado.

**Escenarios de aceptación**:

1. **Escenario**: Búsqueda
   - **Dado** amoxicilina con dos lotes vigentes y uno vencido
   - **Cuando** M1 busca «amox»
   - **Entonces** recibe el producto con su existencia disponible y los dos lotes vigentes en orden FEFO; el vencido no aparece

2. **Escenario**: Lote agotado
   - **Dado** un lote vigente con 0
   - **Cuando** se consulta el producto
   - **Entonces** el lote aparece al final con cantidad 0

3. **Escenario**: Otra sede
   - **Dada** una sede que no está entre las sedes del usuario
   - **Cuando** se consulta
   - **Entonces** responde que la sede no está entre las sedes del usuario

4. **Escenario**: No existe
   - **Dado** un producto del catálogo de otra clínica
   - **Cuando** se consulta
   - **Entonces** responde que el producto no existe

---

### Casos límite

- Los productos archivados no aparecen.
- Máximo 100 resultados por página.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE ofrecer la consulta de productos y existencias de M4 a veterinario, cajero, auxiliar de farmacia y administrador de clínica.
- **FR-002**: El sistema DEBE devolver la existencia disponible de la sede indicada en la consulta (suma de los lotes no vencidos) y sus lotes no vencidos en orden FEFO, con los agotados o negativos al final.
- **FR-003**: El sistema DEBE permitir filtrar por texto, categoría y solo con existencia.
- **FR-004**: El sistema DEBE enviar los importes como texto decimal.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Producto con existencia**: Vista pública del catálogo y del inventario de una sede.

### Reglas de negocio

- **BR-001**: Este servicio es de solo lectura.

### Integración con otros módulos

- **Ofrece** la consulta de productos y existencias de M4 a M1-008 (Consultar productos y existencias (M4)), M3-007 (Consultar productos y existencias (M4)) y a las pantallas de la app de M4.

## Requisitos no funcionales

- **NFR-001**: Rendimiento: la consulta responde de forma casi inmediata para quien la usa.
- **NFR-002**: Compatibilidad: agregar campos no rompe el contrato.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las respuestas cumple la consulta de productos y existencias de M4 (prueba de contrato).
