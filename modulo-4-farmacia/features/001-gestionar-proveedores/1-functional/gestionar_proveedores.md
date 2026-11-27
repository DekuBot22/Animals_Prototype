# Especificación de funcionalidad: Gestionar proveedores

**Creado**: 2026-11-26  
**Feature**: M4-001 · **Módulo**: M4 · Farmacia e Inventario · **Fase global**: 1  
**Caso de uso del diagrama**: «Gestionar proveedores» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Administrador de clínica  
**Pantalla**: Proveedores  

## Resumen

El administrador mantiene los proveedores de medicamentos e insumos: NIT único, razón social, contacto y correo (necesario para enviar órdenes de compra).

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El administrador mantiene los proveedores (Prioridad: P1)

Como administrador de clínica, quiero registrar a mis proveedores, para recibir mercancía y enviarles órdenes de compra.

**Por qué esta prioridad**: Toda entrada de mercancía tiene un proveedor.

**Prueba independiente**: Se puede crear un proveedor y elegirlo al registrar una entrada.

**Escenarios de aceptación**:

1. **Escenario**: Crear
   - **Dado** un NIT que no existe
   - **Cuando** registra el proveedor con correo
   - **Entonces** queda activo y disponible para entradas y órdenes

2. **Escenario**: NIT repetido
   - **Dado** un proveedor con el mismo NIT
   - **Cuando** se registra otro
   - **Entonces** se rechaza con el aviso «Ya existe un proveedor con ese NIT»

3. **Escenario**: NIT inválido
   - **Dado** un dígito de verificación incorrecto
   - **Cuando** se registra
   - **Entonces** se rechaza con el aviso «El NIT o su dígito de verificación no son válidos»

4. **Escenario**: Inactivar
   - **Dado** un proveedor activo
   - **Cuando** se inactiva
   - **Entonces** no se ofrece para entradas ni órdenes nuevas; su historial se conserva

5. **Escenario**: Reactivar
   - **Dado** un proveedor inactivo
   - **Cuando** se reactiva
   - **Entonces** vuelve a ofrecerse para entradas y órdenes nuevas

---

### Casos límite

- Un proveedor no se borra; se inactiva.
- El NIT se guarda sin puntos y con su dígito de verificación aparte.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE permitir al administrador de clínica crear, editar, inactivar y reactivar proveedores.
- **FR-002**: El sistema DEBE validar NIT único en la clínica con dígito de verificación (módulo 11) y formato de correo.
- **FR-003**: El sistema DEBE listar proveedores activos a auxiliar de farmacia para registrar entradas.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Proveedor**: Empresa que vende a la clínica.

### Reglas de negocio

- **BR-001**: Una entrada o una orden solo se registra con un proveedor activo.

## Requisitos no funcionales

- **NFR-001**: Auditoría de cambios.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 0% de las clínicas tiene dos proveedores con el mismo NIT.
