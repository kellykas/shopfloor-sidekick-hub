CREATE TYPE public.app_role AS ENUM ('admin', 'staff');

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  role public.app_role NOT NULL,
  UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;

CREATE POLICY "Users see own roles" ON public.user_roles FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE TABLE public.staff_invites (
  email text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, DELETE ON public.staff_invites TO authenticated;
GRANT ALL ON public.staff_invites TO service_role;
ALTER TABLE public.staff_invites ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners manage invites" ON public.staff_invites FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Existing accounts become owners + staff
INSERT INTO public.user_roles (user_id, role) SELECT id, 'admin' FROM auth.users ON CONFLICT DO NOTHING;
INSERT INTO public.user_roles (user_id, role) SELECT id, 'staff' FROM auth.users ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.handle_new_user_role()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE role = 'admin') THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin'), (NEW.id, 'staff') ON CONFLICT DO NOTHING;
  ELSIF NEW.email IS NOT NULL AND EXISTS (SELECT 1 FROM public.staff_invites WHERE lower(email) = lower(NEW.email)) THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'staff') ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.handle_new_user_role() FROM public, anon, authenticated;
CREATE TRIGGER on_auth_user_created_role AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user_role();

-- Let an already-signed-up user claim staff when their email was invited later
CREATE OR REPLACE FUNCTION public.claim_staff_invite()
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _email text := auth.jwt()->>'email';
BEGIN
  IF auth.uid() IS NULL OR _email IS NULL THEN RETURN false; END IF;
  IF EXISTS (SELECT 1 FROM staff_invites WHERE lower(email) = lower(_email)) THEN
    INSERT INTO user_roles (user_id, role) VALUES (auth.uid(), 'staff') ON CONFLICT DO NOTHING;
  END IF;
  RETURN has_role(auth.uid(), 'staff');
END $$;
REVOKE EXECUTE ON FUNCTION public.claim_staff_invite() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.claim_staff_invite() TO authenticated;

DROP POLICY "Staff manage products" ON public.products;
CREATE POLICY "Staff manage products" ON public.products FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'staff')) WITH CHECK (public.has_role(auth.uid(), 'staff'));
DROP POLICY "Staff view sales" ON public.sales;
CREATE POLICY "Staff view sales" ON public.sales FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'staff'));
DROP POLICY "Staff view sale items" ON public.sale_items;
CREATE POLICY "Staff view sale items" ON public.sale_items FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'staff'));

CREATE OR REPLACE FUNCTION public.record_sale(_items jsonb, _payment_method text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _sale uuid; _it jsonb; _p public.products; _total numeric := 0; _q int;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'staff') THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF _payment_method NOT IN ('cash', 'card', 'mobile money') THEN RAISE EXCEPTION 'Invalid payment method'; END IF;
  IF jsonb_array_length(_items) = 0 THEN RAISE EXCEPTION 'Cart is empty'; END IF;
  INSERT INTO sales(payment_method, created_by) VALUES (_payment_method, auth.uid()) RETURNING id INTO _sale;
  FOR _it IN SELECT * FROM jsonb_array_elements(_items) LOOP
    _q := (_it->>'quantity')::int;
    SELECT * INTO _p FROM products WHERE id = (_it->>'product_id')::uuid FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Product not found'; END IF;
    IF _q <= 0 THEN RAISE EXCEPTION 'Invalid quantity'; END IF;
    IF _p.stock < _q THEN RAISE EXCEPTION 'Not enough stock for %', _p.name; END IF;
    UPDATE products SET stock = stock - _q WHERE id = _p.id;
    INSERT INTO sale_items(sale_id, product_id, product_name, quantity, unit_price) VALUES (_sale, _p.id, _p.name, _q, _p.price);
    _total := _total + _p.price * _q;
  END LOOP;
  UPDATE sales SET total = _total WHERE id = _sale;
  RETURN _sale;
END $$;