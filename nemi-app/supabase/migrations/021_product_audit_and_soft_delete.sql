DROP POLICY IF EXISTS "productos_delete_comercio_owner" ON public.productos;
REVOKE DELETE ON public.productos FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.auditoria FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.audit_product_catalog_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_action text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_action := 'producto_creado';
  ELSIF OLD.disponible AND NOT NEW.disponible THEN
    v_action := 'producto_desactivado';
  ELSIF NOT OLD.disponible AND NEW.disponible THEN
    v_action := 'producto_activado';
  ELSE
    v_action := 'producto_actualizado';
  END IF;

  INSERT INTO public.auditoria (perfil_id, accion, tabla, registro_id, detalles)
  VALUES (
    auth.uid(),
    v_action,
    'productos',
    NEW.id,
    jsonb_build_object(
      'comercio_id', NEW.comercio_id,
      'nombre', NEW.nombre,
      'disponible', NEW.disponible
    )
  );
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.audit_product_catalog_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS productos_audit_change ON public.productos;
CREATE TRIGGER productos_audit_change
  AFTER INSERT OR UPDATE ON public.productos
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_product_catalog_change();
