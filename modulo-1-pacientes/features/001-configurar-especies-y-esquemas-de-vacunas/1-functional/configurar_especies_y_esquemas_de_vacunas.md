# Especificación de funcionalidad: Configurar especies y esquemas de vacunas

**Creado**: 2026-11-26  
**Feature**: M1-001 · **Módulo**: M1 · Pacientes e Historia Clínica · **Fase global**: 1  
**Caso de uso del diagrama**: «Configurar especies y esquemas de vacunas» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Administrador de clínica  
**Pantalla**: Especies y vacunas  

## Resumen

El administrador mantiene las especies, sus razas y el esquema de vacunación de cada especie. El esquema define cada dosis y cada cuántos días se repite; con él M1 calcula la próxima dosis y el carnet.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El administrador mantiene especies y razas (Prioridad: P1)

Como administrador de clínica, quiero mantener las especies y razas que atiende la clínica, para registrar mascotas con datos consistentes.

**Por qué esta prioridad**: Mascotas (M1-004) y esquemas dependen de este catálogo.

**Prueba independiente**: Se puede crear una especie con razas y usarla al registrar una mascota.

**Escenarios de aceptación**:

1. **Escenario**: Siembra inicial
   - **Dada** una clínica que usa M1 por primera vez
   - **Cuando** se consulta el catálogo
   - **Entonces** existen las especies Canino, Felino, Ave, Roedor, Reptil y otro, editables

2. **Escenario**: Raza duplicada
   - **Dada** la raza Criollo en Canino
   - **Cuando** se crea otra Criollo en Canino
   - **Entonces** se rechaza con el aviso «Ya existe esa raza para la especie»

3. **Escenario**: Desactivar raza
   - **Dada** una raza con mascotas registradas
   - **Cuando** se desactiva
   - **Entonces** las mascotas la conservan, pero no se ofrece para nuevas

4. **Escenario**: Reactivar especie
   - **Dada** una especie desactivada
   - **Cuando** el administrador la reactiva
   - **Entonces** vuelve a ofrecerse para las mascotas nuevas; las mascotas que ya la tenían no cambian

---

### Historia de usuario 2 - El administrador configura el esquema de vacunación (Prioridad: P1)

Como administrador, quiero definir las dosis del esquema de cada especie con su edad mínima y su intervalo, para que el sistema proponga la próxima dosis.

**Por qué esta prioridad**: Sin esquema no hay recordatorios de vacunas (M2-016) ni carnet con pendientes (M1-015).

**Prueba independiente**: Se puede guardar un esquema y comprobar que al aplicar una dosis se propone la fecha siguiente.

**Escenarios de aceptación**:

1. **Escenario**: Guardar esquema
   - **Dada** la especie Canino
   - **Cuando** guarda las dosis Múltiple (cada 21 días) y Rabia (cada 365 días)
   - **Entonces** el esquema queda vigente y las dosis conservan su código

2. **Escenario**: Código repetido
   - **Dado** un esquema con dos dosis Rabia
   - **Cuando** se guarda
   - **Entonces** se rechaza con el aviso «Dos dosis del esquema tienen el mismo código» y el esquema anterior sigue igual

3. **Escenario**: Cambio de intervalo
   - **Dado** vacunas ya aplicadas con la regla anterior
   - **Cuando** se cambia el intervalo
   - **Entonces** las próximas dosis ya calculadas no cambian; solo las nuevas aplicaciones usan el intervalo nuevo

---

### Casos límite

- El esquema se reemplaza completo en una sola operación; quitar una dosis la marca inactiva (no se borra) para no romper el historial.
- Una especie inactiva no se ofrece para mascotas nuevas; las existentes la conservan.
- Una dosis sin intervalo es la última del esquema (no genera próxima dosis).

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE sembrar las especies por defecto la primera vez que una clínica usa M1.
- **FR-002**: El sistema DEBE permitir al administrador de clínica crear, renombrar, desactivar y reactivar especies y razas.
- **FR-003**: El sistema DEBE permitir reemplazar el esquema de vacunación de una especie con sus dosis (código, nombre, orden, edad mínima en semanas e intervalo en días).
- **FR-004**: El sistema DEBE validar códigos únicos de especie y de dosis, y nombres únicos de raza por especie.
- **FR-005**: El sistema DEBE ofrecer la lista de especies y razas activas a las pantallas de mascotas (recepcionista, veterinario).
- **FR-006**: Los cambios de esquema NO DEBEN recalcular próximas dosis ya registradas.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Especie**: Código y nombre; activa o inactiva.
- **Raza**: Pertenece a una especie.
- **Esquema de vacunación**: Dosis de una especie con edad mínima e intervalo.

### Reglas de negocio

- **BR-001**: El código de una dosis es estable: es el que viaja en el aviso de vacuna aplicada y el que usa el carnet.
- **BR-002**: Nada de este catálogo se borra físicamente.

## Requisitos no funcionales

- **NFR-001**: Consistencia: el reemplazo del esquema es atómico.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las clínicas nuevas tiene las especies por defecto al primer uso.
- **SC-002**: El 0% de los cambios de esquema altera próximas dosis ya calculadas.
