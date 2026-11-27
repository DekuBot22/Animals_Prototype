# Especificación de funcionalidad: Consultar productos y existencias (M4)

**Creado**: 2026-11-26  
**Feature**: M3-007 · **Módulo**: M3 · Facturación y Caja · **Fase global**: 2  
**Caso de uso del diagrama**: «Consultar productos y existencias (M4)» · **Tipo**: Consulta que este módulo le hace a otro módulo  
**Actores**: «módulo» M4 Farmacia  

## Resumen

Consulta que hace M3 a M4 (la consulta de productos y existencias de M4) para buscar productos, su precio base, su categoría de impuesto, si requieren receta y su existencia en la sede, al registrar una venta de mostrador.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - La caja consulta productos a M4 (Prioridad: P1)

Como cajero, quiero buscar productos con su precio y existencia, para venderlos en mostrador.

**Por qué esta prioridad**: M4 es el dueño del precio de los productos.

**Prueba independiente**: Se puede buscar con un stub de M4 y verificar la traducción de cada respuesta.

**Escenarios de aceptación**:

1. **Escenario**: Búsqueda
   - **Dado** M4 responde dos alimentos
   - **Cuando** el cajero busca alimento
   - **Entonces** ve precio, impuesto y existencia de cada uno

2. **Escenario**: No existe
   - **Dado** M4 responde «El producto no existe en Farmacia»
   - **Cuando** se consulta por id
   - **Entonces** se informa «El producto no existe en Farmacia»

3. **Escenario**: M4 caído
   - **Dado** M4 no responde a tiempo
   - **Cuando** se busca
   - **Entonces** responde «Farmacia no respondió a tiempo. Intente de nuevo en unos segundos»

---

### Casos límite

- Una respuesta de M4 con estructura inválida o con importes mal formados se trata como «Farmacia no respondió a tiempo. Intente de nuevo en unos segundos».

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE consultar a M4 (la consulta de productos y existencias de M4) en nombre del usuario y de la sede activa, con espera limitada y protección ante caídas repetidas.
- **FR-002**: El sistema DEBE ofrecer a la pantalla de venta la búsqueda con el formato del contrato.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Producto vendible**: Datos de M4 para una línea de venta.

### Reglas de negocio

- **BR-001**: M3 no guarda copia del catálogo de M4.

### Integración con otros módulos

- **Consulta** a Farmacia (M4) los productos y existencias, que ofrece M4-006 (Consultar productos y existencias), en nombre del usuario que está usando la pantalla.

## Requisitos no funcionales

- **NFR-001**: Resiliencia: el circuito se abre tras 5 fallos seguidos y prueba a los 30 s.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las respuestas de M4 se traduce según el contrato (prueba con stub).
