# Especificación de funcionalidad: Gestionar productos

**Creado**: 2026-11-26  
**Feature**: M4-002 · **Módulo**: M4 · Farmacia e Inventario · **Fase global**: 1  
**Caso de uso del diagrama**: «Gestionar productos» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Administrador de clínica  
**Pantalla**: Productos  
**Depende de**: [M4-001 Gestionar proveedores](../../001-gestionar-proveedores/1-functional/gestionar_proveedores.md)  

## Resumen

El administrador mantiene el catálogo de productos: categoría, unidad, si requiere receta, si se cobra aparte cuando se usa en una atención, si maneja lote, precio base, categoría de impuesto y stock mínimo por sede. M4 es el dueño de este precio.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El administrador crea y edita productos (Prioridad: P1)

Como administrador de clínica, quiero mantener el catálogo de productos con su precio, para que atención, farmacia y caja usen los mismos datos.

**Por qué esta prioridad**: Es el origen del precio de todo producto (insumos, dispensación y venta).

**Prueba independiente**: Se puede crear un producto y verlo desde M1 en la consulta de productos y existencias.

**Escenarios de aceptación**:

1. **Escenario**: Medicamento
   - **Dado** un código que no existe
   - **Cuando** crea amoxicilina 250 mg como medicamento, en tabletas, con precio 1.200 y categoría de impuesto excluido
   - **Entonces** queda activo, con receta obligatoria y manejo de lote

2. **Escenario**: Insumo incluido
   - **Dado** gasas estériles
   - **Cuando** se crean sin cobro aparte en la atención
   - **Entonces** se descuentan del inventario pero no se cobran aparte en una atención

3. **Escenario**: Cambio de precio
   - **Dado** un producto a 1.200
   - **Cuando** se cambia a 1.300
   - **Entonces** queda en el historial; lo ya dispensado conserva 1.200

4. **Escenario**: Código repetido
   - **Dado** un producto AMX-250
   - **Cuando** se crea otro igual
   - **Entonces** se rechaza con el aviso «Ya existe un producto con ese código»

---

### Historia de usuario 2 - El administrador define el stock mínimo por sede (Prioridad: P2)

Como administrador, quiero definir el stock mínimo de cada producto en cada sede, para recibir alertas a tiempo.

**Por qué esta prioridad**: Las alertas (M4-011) y las órdenes sugeridas (M4-012) dependen de él.

**Prueba independiente**: Se puede definir un mínimo y ver la alerta cuando la existencia baja de él.

**Escenarios de aceptación**:

1. **Escenario**: Mínimo
   - **Dado** amoxicilina en la sede A
   - **Cuando** se define mínimo 50
   - **Entonces** si la existencia baja de 50 aparece «Stock bajo»

2. **Escenario**: Otra sede
   - **Dada** una sede que no está entre las sedes del usuario
   - **Cuando** se define su mínimo
   - **Entonces** se rechaza porque la sede no está entre las sedes del usuario

---

### Casos límite

- medicamento y vacuna siempre manejan lote; medicamento que requiere receta por defecto (editable).
- No se cambia el manejo de lote ni la unidad de un producto con movimientos.
- Archivar no borra: el producto deja de ofrecerse y su kardex se conserva.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE permitir al administrador de clínica crear, editar y archivar productos con código, nombre, presentación, categoría, unidad, requiere receta, facturable en atención, maneja lote, precio base, categoría de impuesto y proveedor preferido.
- **FR-002**: El sistema DEBE validar código único, precio >= 0 con 2 decimales y las reglas de manejo de lote por categoría.
- **FR-003**: El sistema DEBE registrar en el historial cada cambio de precio o de categoría de impuesto.
- **FR-004**: El sistema DEBE permitir definir el stock mínimo de cada producto por sede (las sedes del usuario).
- **FR-005**: El sistema NO DEBE modificar precios ya informados en avisos o líneas anteriores.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Producto**: Lo que la farmacia guarda, entrega o vende.
- **Stock mínimo**: Umbral de alerta por sede.

### Reglas de negocio

- **BR-001**: M4 es el único dueño del precio de los productos.
- **BR-002**: M4 no factura: el precio viaja a M3 en avisos o por la consulta de productos y existencias de M4.

## Requisitos no funcionales

- **NFR-001**: Los importes se manejan como decimales exactos.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de los cambios de precio queda en el historial.
