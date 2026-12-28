CREATE UNIQUE INDEX IF NOT EXISTS idx_viajes_solicitud_once
  ON public.viajes (solicitud_id)
  WHERE solicitud_id IS NOT NULL;

ALTER TABLE public.incidencias
  ADD COLUMN IF NOT EXISTS viaje_id uuid REFERENCES public.viajes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS fotos text[] NOT NULL DEFAULT '{}';

CREATE TABLE public.cobros (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id uuid NOT NULL REFERENCES public.pedidos(id) ON DELETE CASCADE,
  repartidor_id uuid NOT NULL REFERENCES public.repartidores(id) ON DELETE RESTRICT,
  monto numeric(10, 2) NOT NULL CHECK (monto > 0),
  idempotency_key varchar(255) NOT NULL UNIQUE,
  creado_en timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.cobros ENABLE ROW LEVEL SECURITY;

CREATE POLICY "cobros_select_own_repartidor" ON public.cobros
  FOR SELECT
  USING (
    repartidor_id IN (
      SELECT id
      FROM public.repartidores
      WHERE perfil_id = auth.uid()
    )
  );

REVOKE ALL ON public.cobros FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.cobros TO authenticated;

CREATE OR REPLACE FUNCTION public.registrar_cobro(
  p_pedido_id uuid,
  p_monto numeric,
  p_idempotency_key varchar
)
RETURNS TABLE (
  cobro_id uuid,
  pedido_id uuid,
  monto numeric,
  idempotency_key varchar
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_repartidor_id uuid;
  v_existing public.cobros%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión autenticada'
      USING ERRCODE = '28000';
  END IF;
  IF p_idempotency_key IS NULL OR length(trim(p_idempotency_key)) = 0 THEN
    RAISE EXCEPTION 'idempotency_key es obligatorio'
      USING ERRCODE = '22023';
  END IF;
  IF p_monto IS NULL OR p_monto <= 0 THEN
    RAISE EXCEPTION 'El monto debe ser mayor que cero'
      USING ERRCODE = '22023';
  END IF;

  SELECT repartidor.id
  INTO v_repartidor_id
  FROM public.repartidores repartidor
  WHERE repartidor.perfil_id = auth.uid();
  IF v_repartidor_id IS NULL THEN
    RAISE EXCEPTION 'Solo un repartidor puede registrar un cobro'
      USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(p_idempotency_key)::bigint);

  SELECT cobro.*
  INTO v_existing
  FROM public.cobros cobro
  WHERE cobro.idempotency_key = p_idempotency_key;
  IF FOUND THEN
    IF v_existing.pedido_id <> p_pedido_id
      OR v_existing.repartidor_id <> v_repartidor_id
      OR v_existing.monto <> p_monto THEN
      RAISE EXCEPTION 'idempotency_key ya se usó con otros datos'
        USING ERRCODE = '22023';
    END IF;
    cobro_id := v_existing.id;
    pedido_id := v_existing.pedido_id;
    monto := v_existing.monto;
    idempotency_key := v_existing.idempotency_key;
    RETURN NEXT;
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.pedidos pedido
    WHERE pedido.id = p_pedido_id
      AND pedido.repartidor_id = v_repartidor_id
      AND pedido.estado IN ('asignado', 'recogido', 'en_camino', 'entregado')
  ) THEN
    RAISE EXCEPTION 'El pedido no está asignado al repartidor autenticado'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.cobros AS cobro (pedido_id, repartidor_id, monto, idempotency_key)
  VALUES (p_pedido_id, v_repartidor_id, p_monto, p_idempotency_key)
  RETURNING cobro.id, cobro.pedido_id, cobro.monto, cobro.idempotency_key
  INTO cobro_id, pedido_id, monto, idempotency_key;
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_cobro(uuid, numeric, varchar) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_cobro(uuid, numeric, varchar) TO authenticated;
