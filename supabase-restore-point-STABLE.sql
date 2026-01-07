-- ============================================
-- SUPABASE RESTORE POINT - ESTADO ESTABLE
-- Fecha: 2026-01-06
-- Estado: FUNCIONAL ✅
-- ============================================
-- Este script restaura Supabase al último estado estable conocido.
--
-- FUNCIONALIDADES VERIFICADAS:
-- ✅ Usuarios pueden iniciar sesión con licencias activas
-- ✅ Owners pueden ver miembros de su equipo
-- ✅ Owners pueden eliminar integrantes
-- ✅ Owners pueden disolver equipos sin perder licencia
-- ✅ Members heredan licencia del owner
-- ✅ Proyectos compartidos funcionan correctamente
--
-- EJECUTAR: Solo en caso de que algo se rompa en futuro
-- ADVERTENCIA: Este script eliminará y recreará políticas y funciones
-- ============================================

-- ============================================
-- SECCIÓN 1: POLÍTICAS RLS
-- ============================================

-- ----------------------------------------
-- 1.1 POLÍTICAS DE PROFILES
-- ----------------------------------------

-- Eliminar políticas existentes para recrearlas
DROP POLICY IF EXISTS "System can insert profiles" ON profiles;
DROP POLICY IF EXISTS "Users can insert own profile" ON profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON profiles;
DROP POLICY IF EXISTS "users_can_read_profiles" ON profiles;
DROP POLICY IF EXISTS "allow_select_own_and_team" ON profiles;
DROP POLICY IF EXISTS "Users can view own profile" ON profiles;
DROP POLICY IF EXISTS "Users can view own profile and team members" ON profiles;
DROP POLICY IF EXISTS "Owners can view team members" ON profiles;

-- INSERT: Sistema puede crear perfiles
CREATE POLICY "System can insert profiles"
ON profiles
FOR INSERT
TO public
WITH CHECK (true);

-- INSERT: Usuarios pueden crear su propio perfil
CREATE POLICY "Users can insert own profile"
ON profiles
FOR INSERT
TO public
WITH CHECK (auth.uid() = id);

-- UPDATE: Usuarios pueden actualizar su propio perfil
CREATE POLICY "Users can update own profile"
ON profiles
FOR UPDATE
TO public
USING (auth.uid() = id);

-- SELECT: Usuarios autenticados pueden leer todos los perfiles
-- NOTA CRÍTICA: Esta política simple evita errores 500 por referencias circulares
-- Permite que owners vean miembros de su equipo sin complicaciones
CREATE POLICY "users_can_read_profiles"
ON profiles
FOR SELECT
TO authenticated
USING (true);

-- ----------------------------------------
-- 1.2 POLÍTICAS DE PROJECTS
-- ----------------------------------------

-- Eliminar políticas existentes
DROP POLICY IF EXISTS "policy_select" ON projects;
DROP POLICY IF EXISTS "policy_insert" ON projects;
DROP POLICY IF EXISTS "policy_update" ON projects;
DROP POLICY IF EXISTS "policy_delete" ON projects;

-- SELECT: Ver proyectos propios o del equipo
CREATE POLICY "policy_select"
ON projects
FOR SELECT
TO authenticated
USING (
    (auth.uid() = user_id)
    OR
    (
        team_id IS NOT NULL
        AND team_id = (
            SELECT team_id
            FROM profiles
            WHERE id = auth.uid()
        )
    )
);

-- INSERT: Solo crear proyectos con tu propio user_id
CREATE POLICY "policy_insert"
ON projects
FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

-- UPDATE: Actualizar proyectos propios o del equipo
CREATE POLICY "policy_update"
ON projects
FOR UPDATE
TO authenticated
USING (
    (auth.uid() = user_id)
    OR
    (
        team_id IS NOT NULL
        AND team_id = (
            SELECT team_id
            FROM profiles
            WHERE id = auth.uid()
        )
    )
);

-- DELETE: Solo eliminar proyectos propios
CREATE POLICY "policy_delete"
ON projects
FOR DELETE
TO authenticated
USING (auth.uid() = user_id);


-- ============================================
-- SECCIÓN 2: FUNCIONES RPC
-- ============================================

-- ----------------------------------------
-- 2.1 FUNCIÓN: remove_team_member
-- ----------------------------------------
-- Permite al owner expulsar miembros del equipo
-- Limpia proyectos compartidos del miembro expulsado

DROP FUNCTION IF EXISTS remove_team_member(uuid);

CREATE OR REPLACE FUNCTION public.remove_team_member(target_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $function$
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

    -- 5. Limpiar proyectos compartidos del usuario expulsado (volver a privados)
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
$function$;

COMMENT ON FUNCTION remove_team_member(uuid) IS 'Expulsa un miembro del equipo y limpia sus proyectos compartidos (owner only)';


-- ----------------------------------------
-- 2.2 FUNCIÓN: dissolve_team
-- ----------------------------------------
-- Permite al owner disolver completamente su equipo
-- CRÍTICO: Owner mantiene su licencia corporativa

DROP FUNCTION IF EXISTS dissolve_team();

CREATE OR REPLACE FUNCTION public.dissolve_team()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $function$
DECLARE
    caller_id uuid;
    caller_team_id text;
    caller_role text;
    members_count int;
BEGIN
    caller_id := auth.uid();

    IF caller_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'message', 'Usuario no autenticado');
    END IF;

    SELECT team_id, role INTO caller_team_id, caller_role FROM profiles WHERE id = caller_id;

    IF caller_role IS NULL OR caller_role != 'owner' THEN
        RETURN jsonb_build_object('success', false, 'message', 'Solo el owner puede disolver el equipo');
    END IF;

    IF caller_team_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'message', 'No perteneces a ningún equipo');
    END IF;

    SELECT COUNT(*) INTO members_count FROM profiles WHERE team_id = caller_team_id;

    -- Limpiar proyectos
    UPDATE projects SET team_id = NULL WHERE team_id = caller_team_id;

    -- Expulsar miembros (EXCLUIR OWNER)
    UPDATE profiles
    SET team_id = NULL, role = 'member', subscription_status = 'expired'
    WHERE team_id = caller_team_id AND id != caller_id;

    -- Owner mantiene licencia (NO cambia subscription_status ni subscription_tier)
    UPDATE profiles
    SET team_id = NULL, role = 'owner'
    WHERE id = caller_id;

    RETURN jsonb_build_object('success', true, 'message', 'Equipo disuelto exitosamente', 'members_affected', members_count);

EXCEPTION
    WHEN OTHERS THEN
        RETURN jsonb_build_object('success', false, 'message', 'Error: ' || SQLERRM);
END;
$function$;

COMMENT ON FUNCTION dissolve_team() IS 'Permite al owner disolver su equipo. Los miembros pierden acceso pero el owner mantiene su licencia corporativa.';


-- ----------------------------------------
-- 2.3 FUNCIÓN: create_corporate_team_action
-- ----------------------------------------
-- Crea un equipo corporativo con código único

DROP FUNCTION IF EXISTS create_corporate_team_action();

CREATE OR REPLACE FUNCTION public.create_corporate_team_action()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $function$
DECLARE
  v_user_id UUID;
  v_profile RECORD;
  v_new_team_code TEXT;
BEGIN
  v_user_id := auth.uid();

  -- Obtener perfil
  SELECT * INTO v_profile FROM public.profiles WHERE id = v_user_id;

  -- Validar si es Corporate (Insensible a mayúsculas/minúsculas)
  IF lower(v_profile.subscription_tier) != 'corporate' THEN
     RETURN jsonb_build_object('success', false, 'message', 'Requiere licencia Corporativa (Tier actual: ' || v_profile.subscription_tier || ')');
  END IF;

  -- Si ya tiene equipo, devolverlo y asegurar rol owner
  IF v_profile.team_id IS NOT NULL THEN
     UPDATE public.profiles SET role = 'owner' WHERE id = v_user_id;
     RETURN jsonb_build_object('success', true, 'message', 'Ya tienes un equipo.', 'team_code', v_profile.team_id);
  END IF;

  -- Generar código único
  v_new_team_code := 'TEAM-' || floor(random() * 8999 + 1000)::text;

  -- Insertar Team
  INSERT INTO public.teams (team_code, owner_id, name)
  VALUES (v_new_team_code, v_user_id, 'Equipo de ' || v_profile.email);

  -- Actualizar Perfil
  UPDATE public.profiles
  SET
    team_id = v_new_team_code,
    role = 'owner'
  WHERE id = v_user_id;

  RETURN jsonb_build_object('success', true, 'message', 'Equipo creado exitosamente.', 'team_code', v_new_team_code);
END;
$function$;

COMMENT ON FUNCTION create_corporate_team_action() IS 'Crea un equipo corporativo con código TEAM-XXXX único';


-- ----------------------------------------
-- 2.4 FUNCIÓN: join_team_secure
-- ----------------------------------------
-- Permite a un usuario unirse a un equipo existente

DROP FUNCTION IF EXISTS join_team_secure(text);

CREATE OR REPLACE FUNCTION public.join_team_secure(team_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $function$
DECLARE
  v_team_record RECORD;
  v_owner_profile RECORD;
  v_user_id UUID;
  v_member_count INT;
BEGIN
  v_user_id := auth.uid();

  -- 1. Buscar el equipo
  SELECT * INTO v_team_record FROM public.teams
  WHERE upper(public.teams.team_code) = upper(trim(join_team_secure.team_code));

  IF v_team_record IS NULL THEN
    RETURN jsonb_build_object('success', false, 'message', 'El código de equipo no existe.');
  END IF;

  -- 2. Verificar al Dueño (Master License)
  SELECT * INTO v_owner_profile FROM public.profiles WHERE id = v_team_record.owner_id;

  IF v_owner_profile.subscription_status != 'active' AND v_owner_profile.subscription_status != 'partner' THEN
    RETURN jsonb_build_object('success', false, 'message', 'La licencia del dueño del equipo ha vencido.');
  END IF;

  -- 3. Verificar expiración real del dueño
  IF v_owner_profile.subscription_end_date < NOW() AND v_owner_profile.subscription_status != 'partner' THEN
     RETURN jsonb_build_object('success', false, 'message', 'La licencia Master ha caducado.');
  END IF;

  -- 4. Limitar miembros (max 10)
  SELECT COUNT(*) INTO v_member_count FROM public.profiles WHERE team_id = join_team_secure.team_code;
  IF v_member_count >= 10 THEN
     RETURN jsonb_build_object('success', false, 'message', 'El equipo está lleno (Max 10).');
  END IF;

  -- 5. Unir al usuario
  UPDATE public.profiles
  SET
    team_id = join_team_secure.team_code,
    role = 'member',
    subscription_status = 'active',
    subscription_tier = 'standard',
    subscription_end_date = v_owner_profile.subscription_end_date
  WHERE id = v_user_id;

  RETURN jsonb_build_object('success', true, 'message', 'Te has unido al equipo correctamente.');
END;
$function$;

COMMENT ON FUNCTION join_team_secure(text) IS 'Permite a un usuario unirse a un equipo mediante código TEAM-XXXX';


-- ============================================
-- SECCIÓN 3: VERIFICACIÓN
-- ============================================

-- Verificar que todas las políticas se crearon
SELECT
    '✓ Políticas RLS' as status,
    tablename,
    policyname,
    cmd
FROM pg_policies
WHERE tablename IN ('profiles', 'projects')
ORDER BY tablename, cmd, policyname;

-- Verificar que todas las funciones existen
SELECT
    '✓ Funciones RPC' as status,
    routine_name,
    routine_type
FROM information_schema.routines
WHERE routine_schema = 'public'
  AND routine_name IN (
      'remove_team_member',
      'dissolve_team',
      'create_corporate_team_action',
      'join_team_secure',
      'get_team_owner_status'
  )
ORDER BY routine_name;


-- ============================================
-- NOTAS IMPORTANTES
-- ============================================
--
-- 1. POLÍTICA RLS CRÍTICA:
--    La política "users_can_read_profiles" usa USING (true)
--    para permitir que todos los usuarios autenticados lean
--    todos los perfiles. Esto es intencional y necesario para
--    que los owners puedan ver miembros de su equipo.
--
--    ⚠️ NO cambiar a subqueries complejas que causan error 500
--
-- 2. FUNCIÓN dissolve_team:
--    CRÍTICO: El owner mantiene su licencia al disolver.
--    Hay dos UPDATEs separados:
--    - Uno para miembros (AND id != caller_id)
--    - Otro para owner (mantiene subscription_status)
--
-- 3. FUNCIÓN remove_team_member:
--    Limpia proyectos compartidos antes de expulsar.
--    Los proyectos vuelven a ser privados (team_id = NULL)
--
-- 4. FUNCIÓN join_team_secure:
--    Members heredan la fecha de expiración del owner.
--    Max 10 miembros por equipo.
--
-- 5. FUNCIÓN get_team_owner_status:
--    NO está incluida en este restore point porque no
--    fue proporcionada en el estado actual. Si existe,
--    agrégala manualmente.
--
-- ============================================
-- FIN DEL RESTORE POINT
-- ============================================
