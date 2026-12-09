-- Franquiciatarios · Peso real al recibir (Carlos, 2026-12-09).
-- Lo que se compra por peso (jitomate, fruta, carne…) se pesa al llegar y a veces no da lo que dice el ticket o el
-- pedido. Se separan dos cantidades:
-- - Lo recibido (lo que dice el ticket o el pedido): es lo que se paga y lo que suma el P&L (recibido × precio).
-- - Lo que pesó en báscula: es lo que entra al inventario, para que el consumo de las recetas se reste de lo que de
--   verdad hay. Es opcional: sin peso, entra lo recibido, como antes.
-- La diferencia de peso no exige observación (es normal que varíe); queda registrada en la entrada.

-- 1. Entradas: la cantidad es la real; cantidad_nominal guarda lo que decía el ticket o el pedido cuando pesó distinto.
alter table public.franq_entradas
  add column cantidad_nominal numeric
    check (cantidad_nominal is null or (cantidad_nominal > 0 and cantidad_nominal <= 100000));

-- 2. Compras a proveedores: lo que pesó cada renglón al recibirlo (null = no se pesó).
alter table public.franq_compra_recibido
  add column pesado numeric check (pesado is null or (pesado > 0 and pesado <= 100000));

-- Lee el peso opcional de un elemento: null si no viene; error si viene y no es un número válido.
create function public.franq_peso_de(e jsonb) returns numeric
language plpgsql immutable set search_path = public, pg_temp as $$
declare v numeric;
begin
  if e is null or not (e ? 'pesado') or jsonb_typeof(e->'pesado') = 'null' then return null; end if;
  if jsonb_typeof(e->'pesado') <> 'number' then
    raise exception 'El peso en báscula va en números.' using errcode = 'P0001';
  end if;
  v := (e->>'pesado')::numeric;
  if v <= 0 or v > 100000 then
    raise exception 'El peso en báscula va de más de 0 en adelante.' using errcode = 'P0001';
  end if;
  return v;
end $$;
revoke all on function public.franq_peso_de(jsonb) from public, anon, authenticated;

-- 3. Recibir una compra: igual que en la 109, más el peso opcional por renglón ({linea, recibido, pesado?}).
create or replace function public.franq_recibir_compra(p_company integer, p_compra bigint, p_recibido jsonb,
                                                       p_observacion text, p_barista bigint, p_dispositivo text)
returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare q record; v_id bigint; v_obs text := nullif(btrim(coalesce(p_observacion, '')), ''); v_dif boolean := false;
  lin record; v_rec numeric; v_el jsonb; v_peso numeric; v_filas jsonb := '[]'::jsonb;
begin
  select * into q from public.franq_quien(p_company, p_barista);
  perform pg_advisory_xact_lock(hashtext('franq_compra:' || p_compra));
  if not exists (select 1 from public.franq_compras where id = p_compra and company_id = p_company) then
    raise exception 'Esa compra no es de esta sucursal.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.franq_compra_cancelaciones where compra_id = p_compra) then
    raise exception 'Esa compra se canceló.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.franq_compra_recepciones where compra_id = p_compra) then
    raise exception 'Esta compra ya tiene su recepción registrada.' using errcode = 'P0001';
  end if;
  if jsonb_typeof(coalesce(p_recibido, 'null'::jsonb)) <> 'array' then
    raise exception 'Recepción inválida.' using errcode = 'P0001';
  end if;
  for lin in select * from public.franq_compra_lineas where compra_id = p_compra order by orden loop
    v_rec := null; v_el := null; -- un renglón que no viene no debe heredar lo del anterior
    select x into v_el from jsonb_array_elements(p_recibido) x
    where jsonb_typeof(x->'linea') = 'number' and (x->>'linea')::bigint = lin.id limit 1;
    if jsonb_typeof(v_el->'recibido') = 'number' then v_rec := (v_el->>'recibido')::numeric; end if;
    if v_rec is null or v_rec < 0 or v_rec > 100000 then
      raise exception 'Escribe lo que llegó de cada renglón (0 si no llegó).' using errcode = 'P0001';
    end if;
    v_peso := public.franq_peso_de(v_el);
    if v_peso is not null and (lin.insumo_id is null or v_rec = 0) then
      raise exception 'El peso en báscula solo va en lo que llegó y se cuenta en inventario.' using errcode = 'P0001';
    end if;
    if v_rec <> lin.cantidad then v_dif := true; end if;
    v_filas := v_filas || jsonb_build_object('linea_id', lin.id, 'recibido', v_rec, 'pesado', v_peso);
  end loop;
  if v_dif and char_length(coalesce(v_obs, '')) < 3 then
    raise exception 'Explica qué pasó con lo que llegó distinto.' using errcode = 'P0001';
  end if;
  insert into public.franq_compra_recepciones (compra_id, company_id, completo, observacion, barista_id, nombre,
                                               registrado_por, sesion, dispositivo)
  values (p_compra, p_company, not v_dif, v_obs, q.o_barista, q.o_nombre, auth.uid(), auth.jwt()->>'session_id',
          left(p_dispositivo, 300))
  returning id into v_id;
  insert into public.franq_compra_recibido (recepcion_id, linea_id, company_id, recibido, pesado)
  select v_id, t.linea_id, p_company, t.recibido, t.pesado
  from jsonb_to_recordset(v_filas) t(linea_id bigint, recibido numeric, pesado numeric);
  insert into public.franq_entradas (company_id, dia, insumo_id, cantidad, cantidad_nominal, origen,
                                     compra_recepcion_id, nombre, barista_id, registrado_por, sesion, dispositivo)
  select p_company, public.franq_dia_operacion(now()), l.insumo_id, coalesce(r.pesado, r.recibido),
         case when r.pesado is not null and r.pesado <> r.recibido then r.recibido end, 'compra', v_id, q.o_nombre,
         q.o_barista, auth.uid(), auth.jwt()->>'session_id', left(p_dispositivo, 300)
  from public.franq_compra_lineas l join public.franq_compra_recibido r on r.linea_id = l.id and r.recepcion_id = v_id
  where l.insumo_id is not null and r.recibido > 0;
  return v_id;
end $$;

-- 4. Entrada directa (llegó sin solicitud): igual que en la 109, más el peso opcional por renglón.
create or replace function public.franq_entrada_directa(p_company integer, p_proveedor bigint, p_lineas jsonb,
                                                        p_nota text, p_barista bigint, p_dispositivo text)
returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare q record; v_id bigint; v_rec bigint;
begin
  select * into q from public.franq_quien(p_company, p_barista);
  if not exists (select 1 from public.franq_proveedores where id = p_proveedor and company_id = p_company and activo) then
    raise exception 'Elige el proveedor que lo trajo.' using errcode = 'P0001';
  end if;
  insert into public.franq_compras (company_id, proveedor_id, sin_solicitud, nota, barista_id, nombre, registrado_por,
                                    sesion, dispositivo)
  values (p_company, p_proveedor, true, nullif(btrim(coalesce(p_nota, '')), ''), q.o_barista, q.o_nombre, auth.uid(),
          auth.jwt()->>'session_id', left(p_dispositivo, 300))
  returning id into v_id;
  insert into public.franq_compra_lineas (compra_id, company_id, orden, insumo_id, descripcion, unidad, cantidad, precio)
  select v_id, p_company, r.orden, r.insumo_id, r.descripcion, r.unidad, r.cantidad,
         case when q.o_rol = 'barista' then null else r.precio end
  from public.franq_compra_renglones(p_company, p_lineas, false) r;
  if exists (select 1 from jsonb_array_elements(p_lineas) with ordinality x(e, n)
             join public.franq_compra_lineas l on l.compra_id = v_id and l.orden = x.n
             where public.franq_peso_de(x.e) is not null and l.insumo_id is null) then
    raise exception 'El peso en báscula solo va en lo que se cuenta en inventario.' using errcode = 'P0001';
  end if;
  insert into public.franq_compra_recepciones (compra_id, company_id, completo, observacion, barista_id, nombre,
                                               registrado_por, sesion, dispositivo)
  values (v_id, p_company, true, 'Llegó sin solicitud', q.o_barista, q.o_nombre, auth.uid(),
          auth.jwt()->>'session_id', left(p_dispositivo, 300))
  returning id into v_rec;
  insert into public.franq_compra_recibido (recepcion_id, linea_id, company_id, recibido, pesado)
  select v_rec, l.id, p_company, l.cantidad, public.franq_peso_de(x.e)
  from public.franq_compra_lineas l
  join jsonb_array_elements(p_lineas) with ordinality x(e, n) on x.n = l.orden
  where l.compra_id = v_id;
  insert into public.franq_entradas (company_id, dia, insumo_id, cantidad, cantidad_nominal, origen,
                                     compra_recepcion_id, nombre, barista_id, registrado_por, sesion, dispositivo)
  select p_company, public.franq_dia_operacion(now()), l.insumo_id, coalesce(r.pesado, r.recibido),
         case when r.pesado is not null and r.pesado <> r.recibido then r.recibido end, 'compra', v_rec, q.o_nombre,
         q.o_barista, auth.uid(), auth.jwt()->>'session_id', left(p_dispositivo, 300)
  from public.franq_compra_lineas l join public.franq_compra_recibido r on r.linea_id = l.id and r.recepcion_id = v_rec
  where l.compra_id = v_id and l.insumo_id is not null;
  return v_id;
end $$;

-- 5. Recepciones sin precios: también el peso de cada renglón.
create or replace function public.franq_compras_recepcion(p_company integer, p_desde date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if public.franq_rol(p_company) is null then
    raise exception 'No tienes acceso a esta sucursal.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', c.id, 'proveedor', p.nombre, 'sin_solicitud', c.sin_solicitud, 'fecha_esperada', c.fecha_esperada,
      'nota', c.nota, 'nombre', c.nombre, 'registrado_en', c.registrado_en,
      'recepcion', case when r.id is null then null else jsonb_build_object('completo', r.completo,
        'observacion', r.observacion, 'nombre', r.nombre, 'registrado_en', r.registrado_en) end,
      'lineas', (select jsonb_agg(jsonb_build_object('id', l.id, 'insumo_id', l.insumo_id,
          'descripcion', l.descripcion, 'unidad', l.unidad, 'cantidad', l.cantidad,
          'recibido', (select x.recibido from public.franq_compra_recibido x where x.linea_id = l.id),
          'pesado', (select x.pesado from public.franq_compra_recibido x where x.linea_id = l.id))
        order by l.orden) from public.franq_compra_lineas l where l.compra_id = c.id))
    order by c.registrado_en desc)
    from public.franq_compras c
    join public.franq_proveedores p on p.id = c.proveedor_id
    left join public.franq_compra_recepciones r on r.compra_id = c.id
    where c.company_id = p_company
      and not exists (select 1 from public.franq_compra_cancelaciones k where k.compra_id = c.id)
      and (r.id is null or r.registrado_en >= p_desde)), '[]'::jsonb);
end $$;

-- 6. Pedido de la Comercializadora: cada entrada puede traer {insumo, cantidad (lo que pesó), nominal?, sku?}. La
--    conversión SKU → insumo la arma el servidor (OV sugerida); nominal es lo que daba el pedido por equivalencia.
create or replace function public.franq_recibir(p_company integer, p_pedido text, p_folio text, p_diferencias jsonb,
                                                p_observacion text, p_barista bigint, p_dispositivo text,
                                                p_entradas jsonb default '[]'::jsonb) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  q record; v_id bigint; v_dif jsonb := coalesce(p_diferencias, '[]'::jsonb); e jsonb;
  v_ent jsonb := coalesce(p_entradas, '[]'::jsonb);
  v_obs text := nullif(btrim(coalesce(p_observacion, '')), '');
begin
  select * into q from public.franq_quien(p_company, p_barista);
  if p_pedido is null or p_pedido !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'Pedido inválido.' using errcode = 'P0001';
  end if;
  if jsonb_typeof(v_dif) <> 'array' or jsonb_array_length(v_dif) > 200 then
    raise exception 'Diferencias inválidas.' using errcode = 'P0001';
  end if;
  for e in select * from jsonb_array_elements(v_dif) loop
    if coalesce(jsonb_typeof(e) <> 'object' or jsonb_typeof(e->'nombre') <> 'string'
       or char_length(e->>'nombre') not between 1 and 200
       or jsonb_typeof(e->'pedido') <> 'number' or jsonb_typeof(e->'recibido') <> 'number', true)
       or coalesce((e->>'pedido')::numeric < 0 or (e->>'recibido')::numeric < 0
       or (e->>'pedido')::numeric = (e->>'recibido')::numeric, true) then
      raise exception 'Cada diferencia lleva producto, cantidad pedida y recibida (distintas, sin negativos).'
        using errcode = 'P0001';
    end if;
  end loop;
  if jsonb_typeof(v_ent) <> 'array' or jsonb_array_length(v_ent) > 200 then
    raise exception 'Entradas inválidas.' using errcode = 'P0001';
  end if;
  for e in select * from jsonb_array_elements(v_ent) loop
    if coalesce(jsonb_typeof(e) <> 'object' or jsonb_typeof(e->'insumo') <> 'number'
       or jsonb_typeof(e->'cantidad') <> 'number'
       or (e ? 'sku' and jsonb_typeof(e->'sku') not in ('string', 'null'))
       or (e ? 'nominal' and jsonb_typeof(e->'nominal') not in ('number', 'null')), true)
       or coalesce((e->>'cantidad')::numeric <= 0 or (e->>'cantidad')::numeric > 100000, true)
       or coalesce((e->>'nominal')::numeric <= 0 or (e->>'nominal')::numeric > 100000, false)
       or not exists (select 1 from public.franq_insumos i where i.id = (e->>'insumo')::bigint
                      and i.company_id = p_company) then
      raise exception 'Cada entrada lleva un insumo de la lista y una cantidad mayor que 0.' using errcode = 'P0001';
    end if;
  end loop;
  if jsonb_array_length(v_dif) > 0 and char_length(coalesce(v_obs, '')) < 3 then
    raise exception 'Explica qué pasó con lo que llegó distinto.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.franq_recepciones where company_id = p_company and pedido_id = p_pedido) then
    raise exception 'Este pedido ya tiene su recepción registrada.' using errcode = 'P0001';
  end if;
  insert into public.franq_recepciones (company_id, pedido_id, folio, completo, diferencias, observacion, barista_id,
                                        nombre, registrado_por, sesion, dispositivo)
  values (p_company, p_pedido, left(nullif(btrim(coalesce(p_folio, '')), ''), 40), jsonb_array_length(v_dif) = 0,
          v_dif, v_obs, q.o_barista, q.o_nombre, auth.uid(), auth.jwt()->>'session_id', left(p_dispositivo, 300))
  returning id into v_id;
  insert into public.franq_entradas (company_id, dia, insumo_id, cantidad, cantidad_nominal, origen, recepcion_id,
                                     sku, nombre, barista_id, registrado_por, sesion, dispositivo)
  select p_company, public.franq_dia_operacion(now()), (x->>'insumo')::bigint, (x->>'cantidad')::numeric,
         case when jsonb_typeof(x->'nominal') = 'number' and (x->>'nominal')::numeric <> (x->>'cantidad')::numeric
              then (x->>'nominal')::numeric end,
         'pedido', v_id, left(x->>'sku', 60), q.o_nombre, q.o_barista, auth.uid(), auth.jwt()->>'session_id',
         left(p_dispositivo, 300)
  from jsonb_array_elements(v_ent) x;
  return v_id;
end $$;

notify pgrst, 'reload schema';
