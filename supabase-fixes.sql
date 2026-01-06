-- ============================================
-- CORRECCIONES CRÍTICAS PARA SUPABASE
-- Fase 1: Team Management Security & UX Fixes
-- ============================================
-- IMPORTANTE: Ejecutar estos scripts en el Editor SQL de Supabase
-- en el orden que aparecen (1, 2, 3)
-- ============================================

-- ============================================
-- SCRIPT 1: Corregir Política RLS INSERT
-- Vulnerabilidad Crítica de Seguridad
-- ============================================
-- PROBLEMA: Actualmente la política tiene qual = null, permitiendo
-- que cualquier usuario autenticado inserte proyectos con el user_id
-- de OTRO usuario.
--
-- SOLUCIÓN: Agregar verificación WITH CHECK para validar que
-- auth.uid() = user_id
-- ============================================

-- 1. Eliminar política vulnerable existente
DROP POLICY IF EXISTS policy_insert ON projects;

-- 2. Crear nueva política segura
CREATE POLICY policy_insert ON projects
    FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = user_id);

-- 3. Verificar que se creó correctamente
SELECT schemaname, tablename, policyname, qual, with_check
FROM pg_policies
WHERE tablename = 'projects' AND policyname = 'policy_insert';

-- Resultado esperado: with_check debe mostrar "(auth.uid() = user_id)"


-- ============================================
-- SCRIPT 2: Actualizar Función remove_team_member()
-- Prevenir Proyectos Huérfanos
-- ============================================
-- PROBLEMA: Cuando un owner expulsa a un miembro, los proyectos
-- compartidos de ese miembro quedan con team_id apuntando a un equipo
-- del cual ya no es parte (proyectos huérfanos).
--
-- SOLUCIÓN: Al expulsar, limpiar todos los proyectos del miembro
-- (team_id = NULL) para que vuelvan a ser privados.
-- ============================================

CREATE OR REPLACE FUNCTION remove_team_member(target_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    caller_id uuid;
    caller_team_id text;
    caller_role text;
    target_team_id text;
BEGIN
    -- 1. Obtener ID del usuario autenticado
    caller_id := auth.uid();

    IF caller_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'message', 'Usuario no autenticado'
        );
    END IF;

    -- 2. Verificar que el caller sea owner
    SELECT team_id, role
    INTO caller_team_id, caller_role
    FROM profiles
    WHERE id = caller_id;

    IF caller_role IS NULL OR caller_role != 'owner' THEN
        RETURN jsonb_build_object(
            'success', false,
            'message', 'Solo el owner puede expulsar miembros'
        );
    END IF;

    IF caller_team_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'message', 'No perteneces a ningún equipo'
        );
    END IF;

    -- 3. Verificar que el target pertenezca al mismo equipo
    SELECT team_id
    INTO target_team_id
    FROM profiles
    WHERE id = target_user_id;

    IF target_team_id IS NULL OR target_team_id != caller_team_id THEN
        RETURN jsonb_build_object(
            'success', false,
            'message', 'El usuario no pertenece a tu equipo'
        );
    END IF;

    -- 4. No permitir que el owner se expulse a sí mismo
    IF target_user_id = caller_id THEN
        RETURN jsonb_build_object(
            'success', false,
            'message', 'No puedes expulsarte a ti mismo. Usa "Disolver Equipo" en su lugar.'
        );
    END IF;

    -- 5. NUEVO: Limpiar proyectos compartidos del usuario expulsado (volver a privados)
    UPDATE projects
    SET team_id = NULL
    WHERE user_id = target_user_id AND team_id = caller_team_id;

    -- 6. Expulsar al usuario del equipo
    UPDATE profiles
    SET
        team_id = NULL,
        role = 'member',
        subscription_status = 'expired'
    WHERE id = target_user_id;

    -- 7. Retornar éxito
    RETURN jsonb_build_object(
        'success', true,
        'message', 'Miembro expulsado exitosamente'
    );

EXCEPTION
    WHEN OTHERS THEN
        RETURN jsonb_build_object(
            'success', false,
            'message', 'Error al expulsar miembro: ' || SQLERRM
        );
END;
$$;

-- Comentario de la función
COMMENT ON FUNCTION remove_team_member(uuid) IS 'Expulsa un miembro del equipo y limpia sus proyectos compartidos (owner only)';


-- ============================================
-- SCRIPT 3: Crear Función dissolve_team()
-- Permitir a Owners Disolver sus Equipos
-- ============================================
-- PROBLEMA: Los owners pueden crear equipos pero no pueden disolverlos.
-- Quedan atrapados y deben contactar a soporte.
--
-- SOLUCIÓN: Crear función RPC que permita al owner:
-- 1. Expulsar a todos los miembros (pierden acceso)
-- 2. Limpiar todos los proyectos compartidos del equipo
-- 3. Salir del equipo pero MANTENER su licencia corporativa
-- ============================================

-- Eliminar función anterior si existe
DROP FUNCTION IF EXISTS dissolve_team();

CREATE OR REPLACE FUNCTION dissolve_team()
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
    UPDATE profiles
    SET
        team_id = NULL,
        role = 'member',
        subscription_status = 'expired'
    WHERE team_id = caller_team_id
      AND id != caller_id;  -- EXCLUIR AL OWNER

    -- 6. El OWNER sale del equipo pero MANTIENE su licencia corporativa
    UPDATE profiles
    SET
        team_id = NULL,
        role = 'owner'  -- Mantiene el rol owner
        -- NO cambia subscription_status ni subscription_tier
        -- Mantiene su licencia corporativa activa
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

-- Comentario de la función
COMMENT ON FUNCTION dissolve_team() IS 'Permite al owner disolver su equipo. Los miembros pierden acceso pero el owner mantiene su licencia corporativa.';


-- ============================================
-- VERIFICACIÓN FINAL
-- ============================================
-- Ejecutar estos queries para verificar que todo se aplicó correctamente

-- 1. Verificar política RLS INSERT
SELECT policyname, cmd, qual, with_check
FROM pg_policies
WHERE tablename = 'projects' AND policyname = 'policy_insert';
-- Debe mostrar: with_check = "(auth.uid() = user_id)"

-- 2. Verificar función remove_team_member existe
SELECT routine_name, routine_type
FROM information_schema.routines
WHERE routine_name = 'remove_team_member' AND routine_schema = 'public';
-- Debe retornar 1 fila con routine_type = 'FUNCTION'

-- 3. Verificar función dissolve_team existe
SELECT routine_name, routine_type
FROM information_schema.routines
WHERE routine_name = 'dissolve_team' AND routine_schema = 'public';
-- Debe retornar 1 fila con routine_type = 'FUNCTION'

-- ============================================
-- FIN DE SCRIPTS
-- ============================================
-- Si todos los scripts se ejecutaron sin errores,
-- la aplicación ahora tiene:
--
-- ✅ Seguridad RLS mejorada en proyectos
-- ✅ Limpieza automática de proyectos huérfanos
-- ✅ Owners pueden disolver equipos sin perder licencia
-- ============================================
