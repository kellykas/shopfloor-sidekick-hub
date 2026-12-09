CREATE TABLE public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  sku text,
  category text NOT NULL DEFAULT 'General',
  price numeric(12,2) NOT NULL DEFAULT 0,
  cost numeric(12,2) NOT NULL DEFAULT 0,
  stock integer NOT NULL DEFAULT 0,
  low_stock_threshold integer NOT NULL DEFAULT 5,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO authenticated;
GRANT ALL ON public.products TO service_role;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff manage products" ON public.products FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE TABLE public.sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  total numeric(12,2) NOT NULL DEFAULT 0,
  payment_method text NOT NULL DEFAULT 'cash',
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.sales TO authenticated;
GRANT ALL ON public.sales TO service_role;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff view sales" ON public.sales FOR SELECT TO authenticated USING (true);

CREATE TABLE public.sale_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id uuid NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  product_name text NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price numeric(12,2) NOT NULL
);
GRANT SELECT ON public.sale_items TO authenticated;
GRANT ALL ON public.sale_items TO service_role;
ALTER TABLE public.sale_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff view sale items" ON public.sale_items FOR SELECT TO authenticated USING (true);

CREATE OR REPLACE FUNCTION public.record_sale(_items jsonb, _payment_method text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _sale uuid; _it jsonb; _p public.products; _total numeric := 0; _q int;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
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
REVOKE EXECUTE ON FUNCTION public.record_sale(jsonb, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.record_sale(jsonb, text) TO authenticated;