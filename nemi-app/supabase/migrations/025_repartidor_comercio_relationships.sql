DROP POLICY IF EXISTS "relaciones_repartidor_comercio_insert_comercio"
  ON public.relaciones_repartidor_comercio;
CREATE POLICY "relaciones_repartidor_comercio_insert_same_region"
  ON public.relaciones_repartidor_comercio
  FOR INSERT TO authenticated
  WITH CHECK (
    estado = 'activa'
    AND (
      (
        auth.uid() = repartidor_id
        AND public.current_user_role() = 'repartidor'
        AND EXISTS (
          SELECT 1
          FROM public.perfiles comercio
          WHERE comercio.id = relaciones_repartidor_comercio.comercio_id
            AND comercio.tipo_usuario = 'comercio'
            AND comercio.region_id = public.current_user_region_id()
        )
      )
      OR (
        auth.uid() = comercio_id
        AND public.current_user_role() = 'comercio'
        AND EXISTS (
          SELECT 1
          FROM public.perfiles repartidor
          WHERE repartidor.id = relaciones_repartidor_comercio.repartidor_id
            AND repartidor.tipo_usuario = 'repartidor'
            AND repartidor.region_id = public.current_user_region_id()
        )
      )
    )
  );

DROP POLICY IF EXISTS "relaciones_repartidor_comercio_delete_comercio"
  ON public.relaciones_repartidor_comercio;
CREATE POLICY "relaciones_repartidor_comercio_delete_owner"
  ON public.relaciones_repartidor_comercio
  FOR DELETE TO authenticated
  USING (
    (
      auth.uid() = repartidor_id
      AND public.current_user_role() = 'repartidor'
    )
    OR (
      auth.uid() = comercio_id
      AND public.current_user_role() = 'comercio'
    )
  );
