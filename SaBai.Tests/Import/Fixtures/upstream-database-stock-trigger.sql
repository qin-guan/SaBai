-- Upstream's stock-change trigger (migration 0021, with get_current_user_id() from 0029), for the sync writer tests.
-- Same behaviour: every insert or update of medication_stock logs stock_changes rows for the user in
-- app.current_user_id, and raises when there is none, unless app.bypass_triggers is 'true'.
-- Left out: the auth.uid() branch of get_current_user_id() (Supabase Auth does not exist on plain Postgres).
-- Loaded by the sync tests only: DatabaseSourceImportTests seeds medication_stock without a user.

CREATE OR REPLACE FUNCTION public.get_current_user_id()
RETURNS UUID AS $$
DECLARE
  v_user_id UUID;
BEGIN
  BEGIN
    v_user_id := NULLIF(current_setting('app.current_user_id', true), '')::UUID;
  EXCEPTION WHEN OTHERS THEN
    v_user_id := NULL;
  END;

  RETURN v_user_id;
END;
$$ LANGUAGE plpgsql STABLE SET search_path = '';

CREATE OR REPLACE FUNCTION log_medication_stock_changes()
RETURNS TRIGGER AS $$
DECLARE
  v_user_id UUID;
  v_bypass TEXT;
BEGIN
  -- The bypass is used for seeding data in supabase/seeds
  v_bypass := current_setting('app.bypass_triggers', true);
  IF v_bypass = 'true' THEN
    RETURN NEW;
  END IF;

  v_user_id := public.get_current_user_id();

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Action forbidden: User ID not found in auth.uid() or app.current_user_id variable. Wrap with withUserTransaction if applicable.';
  END IF;

  -- HANDLE INSERT
  IF (TG_OP = 'INSERT') THEN
    INSERT INTO public.stock_changes (stock_id, field, previous_value, new_value, user_id, created_at)
    VALUES (NEW.id, 'quantity', '0', NEW.quantity::text, v_user_id, NOW());

    IF NEW.location IS NOT NULL AND NEW.location <> '' THEN
      INSERT INTO public.stock_changes (stock_id, field, previous_value, new_value, user_id, created_at)
      VALUES (NEW.id, 'location', '', NEW.location, v_user_id, NOW());
    END IF;

    IF NEW.stock_status IS NOT NULL THEN
      INSERT INTO public.stock_changes (stock_id, field, previous_value, new_value, user_id, created_at)
      VALUES (NEW.id, 'stock_status', '', NEW.stock_status::text, v_user_id, NOW());
    END IF;

    IF NEW.remarks IS NOT NULL AND NEW.remarks <> '' THEN
      INSERT INTO public.stock_changes (stock_id, field, previous_value, new_value, user_id, created_at)
      VALUES (NEW.id, 'remarks', '', NEW.remarks, v_user_id, NOW());
    END IF;

    RETURN NEW;
  END IF;

  -- HANDLE UPDATE
  IF (TG_OP = 'UPDATE') THEN
    IF OLD.location IS DISTINCT FROM NEW.location THEN
      INSERT INTO public.stock_changes (stock_id, field, previous_value, new_value, user_id, created_at)
      VALUES (NEW.id, 'location', COALESCE(OLD.location, ''), COALESCE(NEW.location, ''), v_user_id, NOW());
    END IF;

    IF OLD.quantity IS DISTINCT FROM NEW.quantity THEN
      INSERT INTO public.stock_changes (stock_id, field, previous_value, new_value, user_id, created_at)
      VALUES (NEW.id, 'quantity', OLD.quantity::text, NEW.quantity::text, v_user_id, NOW());
    END IF;

    IF OLD.stock_status IS DISTINCT FROM NEW.stock_status THEN
      INSERT INTO public.stock_changes (stock_id, field, previous_value, new_value, user_id, created_at)
      VALUES (NEW.id, 'stock_status', OLD.stock_status::text, NEW.stock_status::text, v_user_id, NOW());
    END IF;

    IF OLD.remarks IS DISTINCT FROM NEW.remarks THEN
      INSERT INTO public.stock_changes (stock_id, field, previous_value, new_value, user_id, created_at)
      VALUES (NEW.id, 'remarks', COALESCE(OLD.remarks, ''), COALESCE(NEW.remarks, ''), v_user_id, NOW());
    END IF;

    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

DROP TRIGGER IF EXISTS trigger_log_medication_stock_changes ON medication_stock;

CREATE TRIGGER trigger_log_medication_stock_changes
AFTER INSERT OR UPDATE ON medication_stock
FOR EACH ROW
EXECUTE FUNCTION log_medication_stock_changes();


