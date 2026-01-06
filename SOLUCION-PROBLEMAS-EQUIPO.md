# 🔧 SOLUCIÓN COMPLETA - Problemas de Gestión de Equipos

**Fecha:** 2026-01-06
**Branch:** `claude/code-review-feedback-IFMjx`
**Commit más reciente:** `c2ff9e6`

---

## 📊 ANÁLISIS DE PROBLEMAS REPORTADOS

| # | Problema | Estado | Causa Raíz |
|---|----------|--------|------------|
| **1** | Owner pierde licencia al disolver equipo | ❌ **CRÍTICO - SUPABASE** | Función SQL `dissolve_team()` tiene bug |
| **2** | Contador muestra (0/5) | ✅ **RESUELTO** | Ya corregido en commit `7037554` |
| **3** | No aparecen integrantes en gestión | ✅ **RESUELTO** | Ya corregido en commit `7037554` |
| **4** | Botón disolver mal ubicado (peligroso) | ✅ **RESUELTO** | Ya corregido en commit `c2ff9e6` |

---

## 🚨 PROBLEMA CRÍTICO ENCONTRADO

### **Función `dissolve_team()` en Supabase tiene un BUG**

**Código actual en Supabase (MALO):**
```sql
-- Línea 52-57 de la función actual
UPDATE profiles
SET
    team_id = NULL,
    role = 'member',
    subscription_status = 'expired'
WHERE team_id = caller_team_id;  -- ❌ PONE A TODOS COMO EXPIRED (incluyendo owner)
```

**Por qué está mal:**
- La condición `WHERE team_id = caller_team_id` afecta a **TODOS** los usuarios del equipo
- Esto incluye al owner, quien pierde su licencia corporativa
- El owner queda con `subscription_status = 'expired'` incorrectamente

---

## ✅ SOLUCIONES PASO A PASO

### **PASO 1: Actualizar función SQL en Supabase** ⚠️ **CRÍTICO**

**Ejecuta este script en el SQL Editor de Supabase:**

```sql
-- ============================================
-- CORRECCIÓN CRÍTICA: dissolve_team()
-- El owner DEBE mantener su licencia corporativa
-- ============================================

DROP FUNCTION IF EXISTS dissolve_team();

CREATE OR REPLACE FUNCTION public.dissolve_team()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    caller_id uuid;
    caller_team_id text;
    caller_role text;
    members_count int;
BEGIN
    -- 1. Obtener ID del usuario autenticado
    caller_id := auth.uid();

    IF caller_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'message', 'Usuario no autenticado'
        );
    END IF;

    -- 2. Verificar que el usuario sea owner
    SELECT team_id, role
    INTO caller_team_id, caller_role
    FROM profiles
    WHERE id = caller_id;

    IF caller_role IS NULL OR caller_role != 'owner' THEN
        RETURN jsonb_build_object(
            'success', false,
            'message', 'Solo el owner puede disolver el equipo'
        );
    END IF;

    IF caller_team_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'message', 'No perteneces a ningún equipo'
        );
    END IF;

    -- 3. Contar miembros del equipo
    SELECT COUNT(*)
    INTO members_count
    FROM profiles
    WHERE team_id = caller_team_id;

    -- 4. Limpiar todos los proyectos del equipo (volver a privados)
    UPDATE projects
    SET team_id = NULL
    WHERE team_id = caller_team_id;

    -- 5. Expulsar a TODOS LOS MIEMBROS excepto el owner (pierden acceso)
    -- ⚠️ CAMBIO CRÍTICO: Agregado "AND id != caller_id"
    UPDATE profiles
    SET
        team_id = NULL,
        role = 'member',
        subscription_status = 'expired'
    WHERE team_id = caller_team_id
      AND id != caller_id;  -- 🔥 EXCLUIR AL OWNER

    -- 6. El OWNER sale del equipo pero MANTIENE su licencia corporativa
    -- ⚠️ NUEVO: Update separado solo para el owner
    UPDATE profiles
    SET
        team_id = NULL,
        role = 'owner'  -- Mantiene el rol owner
        -- ✅ NO cambia subscription_status
        -- ✅ NO cambia subscription_tier
        -- ✅ NO cambia subscription_end_date
        -- El owner mantiene su licencia corporativa activa
    WHERE id = caller_id;

    -- 7. Retornar éxito
    RETURN jsonb_build_object(
        'success', true,
        'message', 'Equipo disuelto exitosamente',
        'members_affected', members_count
    );

EXCEPTION
    WHEN OTHERS THEN
        RETURN jsonb_build_object(
            'success', false,
            'message', 'Error al disolver el equipo: ' || SQLERRM
        );
END;
$$;

COMMENT ON FUNCTION dissolve_team() IS 'Permite al owner disolver su equipo. Los miembros pierden acceso pero el owner mantiene su licencia corporativa.';
```

**Verificar que se aplicó correctamente:**
```sql
-- Debe mostrar la nueva versión con dos UPDATE separados
SELECT pg_get_functiondef(oid)
FROM pg_proc
WHERE proname = 'dissolve_team';
```

---

### **PASO 2: Actualizar código del frontend**

```bash
git pull origin claude/code-review-feedback-IFMjx
```

**Cambios que traerá:**

#### ✅ Commit `7037554` - Miembros visibles y contador correcto
- `App.tsx`: Pasa `teamMembers` a ProjectHub
- `App.tsx`: Pasa `onKickMember` a ProjectHub
- Ahora el contador muestra la cantidad real (ej: "Gestionar (3/10)")
- Los integrantes aparecen en el modal de "Gestión de Equipo"
- El botón "Eliminar" funciona para cada integrante

#### ✅ Commit `c2ff9e6` - Botón disolver movido (seguridad UX)
- `components/ProjectHub.tsx`: Eliminado botón del header
- `components/ProjectHub.tsx`: Agregado botón dentro del modal "Gestión de Equipo"
- Ahora el owner debe abrir deliberadamente el modal para ver el botón
- Reduce significativamente el riesgo de eliminaciones accidentales

---

## 🎯 COMPARACIÓN ANTES vs DESPUÉS

### **ANTES (Código Antiguo)**
```typescript
// ❌ dissolve_team() en Supabase
UPDATE profiles
SET team_id = NULL, role = 'member', subscription_status = 'expired'
WHERE team_id = caller_team_id;  // TODOS quedan expired

// ❌ Frontend
<ProjectHub teamMembers={[]} />  // Array vacío, contador (0/5)

// ❌ UI
[Header] [... Copiar ID] [💣 Disolver]  // Botón peligroso en header
```

### **DESPUÉS (Código Corregido)**
```typescript
// ✅ dissolve_team() en Supabase
UPDATE profiles ... WHERE team_id = caller_team_id AND id != caller_id;  // Miembros expired
UPDATE profiles SET team_id = NULL, role = 'owner' WHERE id = caller_id;  // Owner mantiene licencia

// ✅ Frontend
<ProjectHub teamMembers={actualMembers} onKickMember={kickFn} />  // Contador correcto

// ✅ UI
[Header] [... Copiar ID]
[Modal Gestión]
  - Lista de miembros con botón Eliminar
  - [⚠️ Disolver Equipo Permanentemente]  // Botón seguro dentro del modal
```

---

## 📋 CHECKLIST DE VERIFICACIÓN

Después de aplicar las soluciones, verifica:

### **En Supabase:**
- [ ] Ejecutaste el script corregido de `dissolve_team()`
- [ ] Verificaste que la función tiene dos UPDATE separados
- [ ] La verificación SQL retorna la nueva definición

### **En el Frontend:**
- [ ] Hiciste `git pull origin claude/code-review-feedback-IFMjx`
- [ ] El contador muestra cantidad real (ej: 3/10 en vez de 0/5)
- [ ] Los integrantes aparecen en "Gestión de Equipo"
- [ ] El botón "Eliminar" funciona para cada integrante
- [ ] El botón "Disolver Equipo" está DENTRO del modal, no en el header

### **Pruebas Finales:**
- [ ] **Como member**: Puedo ver mi equipo y proyectos compartidos
- [ ] **Como owner**: Puedo ver todos los miembros en "Gestionar (X/10)"
- [ ] **Como owner**: Puedo eliminar miembros individualmente
- [ ] **Como owner**: Al disolver el equipo, YO mantengo mi licencia activa
- [ ] **Como member expulsado**: Pierdo acceso y mis proyectos vuelven privados

---

## 🔍 OTROS HALLAZGOS IDENTIFICADOS

### **✅ Estado Actual Positivo:**

1. **RLS Policy de INSERT** ✅ **CORRECTO**
   - Ya tiene `WITH CHECK (auth.uid() = user_id)`
   - Previene que usuarios inserten proyectos como otros usuarios

2. **Función `remove_team_member()`** ✅ **CORRECTO**
   - Ya limpia proyectos huérfanos correctamente
   - Incluye validaciones de owner y team_id

3. **Constraints y Foreign Keys** ✅ **BIEN**
   - `projects.user_id` tiene FK a `profiles.id`
   - `profiles.id` tiene FK a `auth.users`

### **⚠️ Optimizaciones Pendientes (No críticas):**

1. **Falta índice en `projects.team_id`**
   - Queries lentas con 1000+ proyectos
   - Solución: `CREATE INDEX idx_projects_team_id ON projects(team_id);`

2. **Falta índice en `profiles.team_id`**
   - Búsquedas de miembros pueden ser lentas
   - Solución: `CREATE INDEX idx_profiles_team_id ON profiles(team_id);`

3. **Columna `client` no conectada**
   - Existe en DB pero código usa `data._meta_client`
   - Posible refactor futuro para consistencia

4. **Columnas `full_name` y `avatar_url` sin usar**
   - Existen en DB pero no se usan en el frontend
   - Posible feature futura de perfiles

---

## 🎓 LECCIONES APRENDIDAS

1. **Dos UPDATE separados son necesarios** cuando diferentes grupos necesitan tratamiento diferente
2. **La condición WHERE debe excluir explícitamente** (`AND id != caller_id`)
3. **Props deben pasarse completamente** desde App.tsx hasta componentes hijos
4. **Botones destructivos deben estar protegidos** con múltiples pasos de confirmación

---

## 📞 SOPORTE

Si después de aplicar todas las soluciones sigues teniendo problemas:

1. Revisa los logs de Supabase (SQL Editor → Logs)
2. Abre DevTools Console en el navegador (F12)
3. Verifica que `git status` muestre el commit `c2ff9e6`
4. Ejecuta las queries de verificación en Supabase

---

**🎉 Con estas correcciones, tu sistema de gestión de equipos estará completamente funcional y seguro.**
