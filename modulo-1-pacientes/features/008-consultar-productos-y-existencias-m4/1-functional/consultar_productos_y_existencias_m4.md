# Especificación de funcionalidad: Consultar productos y existencias (M4)

**Creado**: 2026-11-26  
**Feature**: M1-008 · **Módulo**: M1 · Pacientes e Historia Clínica · **Fase global**: 1  
**Caso de uso del diagrama**: «Consultar productos y existencias (M4)» · **Tipo**: Consulta que este módulo le hace a otro módulo  
**Actores**: «módulo» M4 Farmacia  

## Resumen

Consulta a M4 los productos y lotes disponibles en la sede al registrar insumos y vacunas (M1-010) y al vincular medicamentos de una receta (M1-011), en nombre del veterinario que está usando la pantalla.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - M1 consulta productos y lotes a M4 (Prioridad: P1)

Como módulo de pacientes, quiero consultar a M4 los productos y lotes disponibles en la sede, para registrar exactamente lo que se aplicó.

**Por qué esta prioridad**: El lote es obligatorio para trazabilidad de vacunas y medicamentos.

**Prueba independiente**: Se puede buscar un producto con una M4 simulada y verificar cómo se interpreta cada respuesta.

**Escenarios de aceptación**:

1. **Escenario**: Consulta exitosa
   - **Dado** M4 responde con el producto y dos lotes
   - **Cuando** M1 busca el producto
   - **Entonces** recibe precio base, categoría de impuesto, si es facturable y los lotes en orden FEFO

2. **Escenario**: Producto inexistente
   - **Dado** M4 responde «El producto no existe en Farmacia»
   - **Cuando** M1 consulta por id
   - **Entonces** informa «El producto no existe en Farmacia» sin reintentar

3. **Escenario**: M4 caído
   - **Dado** M4 no responde a tiempo
   - **Cuando** M1 consulta
   - **Entonces** responde «Farmacia no respondió a tiempo. Intente de nuevo en unos segundos» y la pantalla permite seguir con los servicios

---

### Casos límite

- Si M4 responde con datos mal formados o con importes en un formato no admitido, se trata como si M4 no hubiera respondido a tiempo.
- M1 no guarda copia del catálogo de M4: solo copia en cada línea los datos del producto al registrarla.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE consultar a M4 los productos y existencias en nombre del usuario y para la sede en la que está trabajando.
- **FR-002**: El sistema DEBE limitar el tiempo de espera a M4 y dejar de consultarla por un momento cuando falla varias veces seguidas, para no dejar la pantalla esperando.
- **FR-003**: El sistema DEBE distinguir un producto que no existe de una falla de M4 (no responde a tiempo, error del servicio, red caída o respuesta mal formada).
- **FR-004**: El sistema NO DEBE sustituir un dato faltante por un valor supuesto.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Producto disponible**: Datos de M4 necesarios para una línea de insumo.

### Reglas de negocio

- **BR-001**: M4 es el dueño del precio de los productos; M1 lo copia en la línea al registrarla.

### Integración con otros módulos

- **Consulta** a Farmacia (M4) los productos y existencias, que ofrece M4-006 (Consultar productos y existencias), en nombre del usuario que está usando la pantalla.

## Requisitos no funcionales

- **NFR-001**: Resiliencia: si M4 falla varias veces seguidas, M1 deja de consultarla un momento y vuelve a probar más tarde.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las respuestas de M4 se interpreta como se acordó con M4.
