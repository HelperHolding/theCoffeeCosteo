-- Traspasos entre sucursales (Carlos, 2026-12-21). Una sucursal da de baja artículos de su inventario y se los pasa a
-- otra; la que recibe confirma lo que llegó y le entra a su inventario.
-- - Solo entre sucursales del MISMO grupo de franq_traspaso_grupos. Hoy: las 11 propias de Guadalajara, sin Plaza
--   Sania (808, otro dueño). Abrir otra sucursal = un insert en esa tabla (es la única regla; menú, página y RPC la leen).
-- - Se descuenta AL ENVIAR: la salida son los renglones del traspaso (Existencias los resta como las mermas, sin serlo).
--   Cancelar (antes de recibir) regresa lo enviado como entrada a la hora de la cancelación: no se reescribe historia.
-- - Al recibir, cada renglón es obligatorio (0 si no llegó); lo recibido entra al destino como entrada 'traspaso'.
-- - Lo que no llegó queda «en tránsito» hasta que la gerencia que envía lo resuelve: «regresó» (entra de nuevo a su
--   inventario) o «se perdió» (ya se descontó al enviar; queda como pérdida del traspaso, sin merma ni doble descuento).
-- - El costo se fija al enviar, por renglón y por unidad de la que envía (con IVA): su costo propio; si no, el de
--   Costeo de su ciudad (base Essentia); si no, el de Costeo general. Solo la gerencia de las dos sucursales lo ve.
-- - Crea la gerencia (gerente o franquiciatario); confirma la recepción cualquier rol de la que recibe (el barista
--   declara quién es); cancela y resuelve la gerencia de la que envía. Todo es solo inserción.

-- 1. La regla: qué sucursales traspasan y entre cuáles (mismo grupo).
create table public.franq_traspaso_grupos (
  company_id integer primary key check (company_id > 0),
  grupo text not null check (grupo ~ '^[a-z]+(-[a-z]+)*$'),
  nota text
);
alter table public.franq_traspaso_grupos enable row level security;
revoke all on public.franq_traspaso_grupos from anon, authenticated;
insert into public.franq_traspaso_grupos (company_id, grupo, nota) values
  (384, 'gdl', 'Ventura'), (457, 'gdl', 'Aleden'), (459, 'gdl', 'Legacy'), (477, 'gdl', 'Granja'),
  (513, 'gdl', 'Namóra'), (514, 'gdl', 'Essentia'), (515, 'gdl', 'Chapu 67'), (518, 'gdl', 'Calle Ottawa'),
  (532, 'gdl', 'Rubén Darío'), (567, 'gdl', 'Gran Plaza'), (631, 'gdl', 'Forum Tlaquepaque');
-- Sin 808 (Plaza Sania): es franquicia de otro dueño. Decisión de Carlos, 2026-12-21: «solo entre GDL por el momento».

-- Destinos válidos desde una sucursal (para el menú y la página). Vacío sin acceso a la sucursal o sin grupo.
create function public.franq_traspaso_destinos(p_company integer) returns integer[]
language sql stable security definer set search_path = public, pg_temp as $$
  select case when public.franq_rol(p_company) is null then '{}'::integer[] else coalesce(array(
    select g2.company_id from public.franq_traspaso_grupos g1
    join public.franq_traspaso_grupos g2 on g2.grupo = g1.grupo and g2.company_id <> g1.company_id
    where g1.company_id = p_company order by 1), '{}'::integer[]) end
$$;
revoke all on function public.franq_traspaso_destinos(integer) from public, anon;
grant execute on function public.franq_traspaso_destinos(integer) to authenticated;

-- 2. Tablas (solo inserción). company_id = la que envía; destino_id = la que recibe (en cada tabla, para la RLS).
create table public.franq_traspasos (
  id bigint generated always as identity primary key,
  company_id integer not null check (company_id > 0),
  destino_id integer not null check (destino_id > 0 and destino_id <> company_id),
  dia date not null,
  nota text check (nota is null or char_length(nota) <= 500),
  idempotencia uuid not null unique,
  nombre text not null,
  registrado_por uuid not null references auth.users (id),
  registrado_en timestamptz not null default now(),
  sesion text,
  dispositivo text check (dispositivo is null or char_length(dispositivo) <= 300)
);
create index franq_traspasos_origen on public.franq_traspasos (company_id, registrado_en desc);
create index franq_traspasos_destino on public.franq_traspasos (destino_id, registrado_en desc);

-- cantidad: en la unidad de la que envía; cantidad_destino = cantidad × factor, en la unidad de la que recibe.
create table public.franq_traspaso_lineas (
  id bigint generated always as identity primary key,
  traspaso_id bigint not null references public.franq_traspasos (id),
  company_id integer not null check (company_id > 0),
  destino_id integer not null check (destino_id > 0),
  orden integer not null,
  insumo_id bigint not null references public.franq_insumos (id),
  insumo_destino_id bigint not null references public.franq_insumos (id),
  nombre text not null,
  unidad text not null,
  nombre_destino text not null,
  unidad_destino text not null,
  cantidad numeric not null check (cantidad > 0 and cantidad <= 100000),
  factor numeric not null check (factor > 0),
  cantidad_destino numeric not null check (cantidad_destino > 0 and cantidad_destino <= 100000),
  alta_destino boolean not null default false, -- el traspaso dio de alta (o reactivó) el artículo en la que recibe
  registrado_en timestamptz not null default now(), -- la del envío (misma transacción): ahí sale del inventario
  unique (traspaso_id, orden)
);
create index franq_traspaso_lineas_insumo on public.franq_traspaso_lineas (insumo_id);
create index franq_traspaso_lineas_destino on public.franq_traspaso_lineas (insumo_destino_id);
create index franq_traspaso_lineas_company on public.franq_traspaso_lineas (company_id, registrado_en);

-- Costo por unidad de la que envía (con IVA). Aparte, porque la cuenta de baristas no ve montos.
create table public.franq_traspaso_costos (
  linea_id bigint primary key references public.franq_traspaso_lineas (id),
  company_id integer not null check (company_id > 0),
  destino_id integer not null check (destino_id > 0),
  costo_unitario numeric check (costo_unitario is null or (costo_unitario >= 0 and costo_unitario <= 10000000)),
  fuente text not null check (fuente in ('sucursal', 'ciudad', 'costeo', 'sin-costo'))
);

create table public.franq_traspaso_cancelaciones (
  traspaso_id bigint primary key references public.franq_traspasos (id),
  company_id integer not null check (company_id > 0),
  destino_id integer not null check (destino_id > 0),
  motivo text not null check (char_length(btrim(motivo)) between 3 and 300),
  nombre text not null,
  registrado_por uuid not null references auth.users (id),
  registrado_en timestamptz not null default now()
);

create table public.franq_traspaso_recepciones (
  id bigint generated always as identity primary key,
  traspaso_id bigint not null unique references public.franq_traspasos (id),
  company_id integer not null check (company_id > 0),
  destino_id integer not null check (destino_id > 0),
  completo boolean not null,
  observacion text check (observacion is null or char_length(observacion) <= 1000),
  barista_id bigint references public.franq_baristas (id),
  nombre text not null,
  registrado_por uuid not null references auth.users (id),
  registrado_en timestamptz not null default now(),
  sesion text,
  dispositivo text check (dispositivo is null or char_length(dispositivo) <= 300),
  constraint franq_traspaso_recepciones_observacion check (
    completo or char_length(btrim(coalesce(observacion, ''))) >= 3)
);
create index franq_traspaso_recepciones_destino on public.franq_traspaso_recepciones (destino_id, registrado_en desc);
create index franq_traspaso_recepciones_barista on public.franq_traspaso_recepciones (barista_id);

-- Recibido por renglón, en la unidad de la que recibe.
create table public.franq_traspaso_recibido (
  recepcion_id bigint not null references public.franq_traspaso_recepciones (id),
  linea_id bigint not null unique references public.franq_traspaso_lineas (id),
  company_id integer not null check (company_id > 0),
  destino_id integer not null check (destino_id > 0),
  recibido numeric not null check (recibido >= 0 and recibido <= 100000),
  primary key (recepcion_id, linea_id)
);

-- Lo que quedó en tránsito, resuelto por la que envía (uno por renglón).
create table public.franq_traspaso_resoluciones (
  linea_id bigint primary key references public.franq_traspaso_lineas (id),
  company_id integer not null check (company_id > 0),
  destino_id integer not null check (destino_id > 0),
  resultado text not null check (resultado in ('regreso', 'perdida')),
  cantidad numeric not null check (cantidad > 0),
  nota text check (nota is null or char_length(nota) <= 300),
  nombre text not null,
  registrado_por uuid not null references auth.users (id),
  registrado_en timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['franq_traspasos', 'franq_traspaso_lineas', 'franq_traspaso_costos',
                           'franq_traspaso_cancelaciones', 'franq_traspaso_recepciones', 'franq_traspaso_recibido',
                           'franq_traspaso_resoluciones'] loop
    execute format('create trigger %1$s_solo_insercion before update or delete on public.%1$s
                    for each row execute function public.franq_solo_insercion()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
  -- Lo ven todos los de la sucursal que envía y los de la que recibe; los costos, solo la gerencia de las dos.
  foreach t in array array['franq_traspasos', 'franq_traspaso_lineas', 'franq_traspaso_cancelaciones',
                           'franq_traspaso_recepciones', 'franq_traspaso_recibido', 'franq_traspaso_resoluciones'] loop
    execute format('create policy lectura on public.%I for select to authenticated using ((select public.franq_es_admin())
                    or company_id = any ((select public.franq_companias())::integer[])
                    or destino_id = any ((select public.franq_companias())::integer[]))', t);
  end loop;
end $$;
create policy lectura on public.franq_traspaso_costos for select to authenticated using (
  (select public.franq_es_admin())
  or company_id = any ((select public.franq_companias_gestor())::integer[])
  or destino_id = any ((select public.franq_companias_gestor())::integer[]));

-- 3. Inventario: entradas de origen 'traspaso' (lo recibido en el destino; lo que regresa al que envía por cancelación
--    o por «regresó») y artículos dados de alta por un traspaso.
alter table public.franq_entradas add column traspaso_id bigint references public.franq_traspasos (id);
create index franq_entradas_traspaso on public.franq_entradas (traspaso_id);
alter table public.franq_entradas drop constraint franq_entradas_origen;
alter table public.franq_entradas
  add constraint franq_entradas_origen check (origen in ('pedido', 'proveedor', 'compra', 'traspaso')),
  add constraint franq_entradas_traspaso check ((origen = 'traspaso') = (traspaso_id is not null));

-- Una entrada de traspaso no se corrige ni se anula desde Existencias: se maneja desde Traspasos.
create function public.franq_entradas_traspaso_guardia() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.corrige_id is not null
     and exists (select 1 from public.franq_entradas e where e.id = new.corrige_id and e.origen = 'traspaso') then
    raise exception 'Las entradas de un traspaso no se corrigen aquí; se manejan desde Traspasos.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger franq_entradas_traspaso_guardia before insert on public.franq_entradas
  for each row execute function public.franq_entradas_traspaso_guardia();

do $$
declare c record;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.franq_insumos'::regclass and contype = 'c'
             and pg_get_constraintdef(oid) ~ 'origen' loop
    execute format('alter table public.franq_insumos drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.franq_insumos
  add constraint franq_insumos_origen check (origen in ('sugerido', 'manual', 'importado', 'traspaso'));

-- Unidad de conteo → unidad de Costeo para traspasar. Estricta: solo familias que se convierten sin adivinar
-- (paquete con presentación, «paquete de N gr/ml», kg ↔ g, litro ↔ ml, pieza ↔ pza). Cualquier otra (caja, bolsa,
-- charola…) da null y el envío pide la misma unidad en las dos sucursales; la 112 las toma como 1 pieza y aquí eso
-- convertiría 1 caja en 1 pieza sin avisar.
create function public.franq_traspaso_factor(p_unidad text, p_costeo text, p_presentacion numeric) returns numeric
language sql immutable set search_path = public, pg_temp as $$
  select case
    when u ~ '^paquete de [0-9]+([.][0-9]+)? *(g|gr|grs|gramo|gramos)\M' then
      case when p_costeo = 'gr' then nullif(substring(u from '^paquete de ([0-9]+[.]?[0-9]*)')::numeric, 0) end
    when u ~ '^paquete de [0-9]+([.][0-9]+)? *(ml|mililitro|mililitros)\M' then
      case when p_costeo = 'ml' then nullif(substring(u from '^paquete de ([0-9]+[.]?[0-9]*)')::numeric, 0) end
    when u ~ '^paquete' then case when p_costeo = 'pza' then greatest(coalesce(p_presentacion, 1), 1) end
    when u ~ '^(kg|kgs|kilo|kilos|kilogramo|kilogramos)\M' then case when p_costeo = 'gr' then 1000 end
    when u ~ '^(l|lt|lts|litro|litros)\M' then case when p_costeo = 'ml' then 1000 end
    when u ~ '^(g|gr|grs|gramo|gramos)\M' then case when p_costeo = 'gr' then 1 end
    when u ~ '^(ml|mililitro|mililitros)\M' then case when p_costeo = 'ml' then 1 end
    when u ~ '^(pieza|piezas|pza|pzas|unidad|unidades)\M' then case when p_costeo = 'pza' then 1 end
  end
  from (select translate(lower(btrim(coalesce(p_unidad, ''))), 'áéíóú', 'aeiou') u) x
$$;
revoke all on function public.franq_traspaso_factor(text, text, numeric) from public, anon, authenticated;

-- Deja activo un artículo de la lista (lo que llega o regresa por un traspaso entra aunque lo hubieran dado de baja).
create function public.franq_traspaso_activar(p_insumo bigint) returns void
language plpgsql set search_path = public, pg_temp as $$
begin
  update public.franq_insumos set activo = true, actualizado_por = auth.uid(), actualizado_en = now()
  where id = p_insumo and not activo;
exception when unique_violation then
  raise exception 'Hay otro artículo activo con el mismo nombre que «%»; da de baja uno de los dos en la lista.',
    (select nombre from public.franq_insumos where id = p_insumo) using errcode = 'P0001';
end $$;
revoke all on function public.franq_traspaso_activar(bigint) from public, anon, authenticated;

-- 4. Enviar. p_lineas = [{insumo, cantidad, destino?}]; destino = artículo de la que recibe elegido a mano.
--    Sin destino: el activo de la que recibe ligado al mismo insumo de Costeo; si no, el activo con el mismo nombre;
--    si no, el que dio de baja con ese insumo o ese nombre (se reactiva); si no hay, se le da de alta (mismo
--    nombre, unidad, categoría y artículo de Costeo, fuera del conteo diario: eso lo decide su gerencia). Cancelar deshace la alta si no se usó. La misma idempotencia
--    devuelve el mismo traspaso (doble toque o reintento sin red).
create function public.franq_traspaso_enviar(p_company integer, p_destino integer, p_lineas jsonb, p_nota text,
                                             p_idempotencia uuid, p_dispositivo text)
returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare q record; v_id bigint; v_previo record; e jsonb; o public.franq_insumos; d public.franq_insumos;
  v_cant numeric; v_factor numeric; v_f_o numeric; v_f_d numeric; i public.insumos; v_alta boolean;
  v_orden integer := 0; v_linea bigint; v_costo numeric; v_fuente text; v_vistos bigint[] := '{}';
  v_cd numeric; v_base integer;
begin
  if not public.franq_es_gestor(p_company) then
    raise exception 'Solo el gerente o el franquiciatario envían traspasos.' using errcode = '42501';
  end if;
  select * into q from public.franq_quien(p_company, null);
  if p_destino is null or p_destino = p_company or not (p_destino = any (public.franq_traspaso_destinos(p_company))) then
    raise exception 'Solo se traspasa entre sucursales de Guadalajara.' using errcode = '42501';
  end if;
  if p_idempotencia is null then raise exception 'Traspaso inválido.' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtextextended('franq_traspaso_enviar:' || p_idempotencia::text, 0));
  select * into v_previo from public.franq_traspasos where idempotencia = p_idempotencia;
  if v_previo.id is not null then
    if v_previo.company_id <> p_company or v_previo.destino_id <> p_destino then
      raise exception 'Traspaso inválido.' using errcode = 'P0001';
    end if;
    return v_previo.id;
  end if;
  if jsonb_typeof(coalesce(p_lineas, 'null'::jsonb)) <> 'array' or jsonb_array_length(p_lineas) not between 1 and 100 then
    raise exception 'Agrega de 1 a 100 artículos.' using errcode = 'P0001';
  end if;
  insert into public.franq_traspasos (company_id, destino_id, dia, nota, idempotencia, nombre, registrado_por, sesion,
                                      dispositivo)
  values (p_company, p_destino, public.franq_dia_operacion(now()), nullif(btrim(coalesce(p_nota, '')), ''),
          p_idempotencia, q.o_nombre, auth.uid(), auth.jwt()->>'session_id', left(p_dispositivo, 300))
  returning id into v_id;
  for e in select * from jsonb_array_elements(p_lineas) loop
    if coalesce(jsonb_typeof(e->'insumo'), '') <> 'number' or coalesce(jsonb_typeof(e->'cantidad'), '') <> 'number'
       or coalesce(jsonb_typeof(e->'destino'), 'null') not in ('number', 'null') then
      raise exception 'Cada renglón lleva artículo y cantidad.' using errcode = 'P0001';
    end if;
    select * into o from public.franq_insumos where id = (e->>'insumo')::bigint and company_id = p_company and activo;
    if o.id is null then raise exception 'Ese artículo no está en la lista de esta sucursal.' using errcode = 'P0001'; end if;
    if o.id = any (v_vistos) then
      raise exception '«%» viene dos veces; júntalo en un renglón.', o.nombre using errcode = 'P0001';
    end if;
    v_vistos := v_vistos || o.id;
    v_cant := (e->>'cantidad')::numeric;
    if v_cant <= 0 or v_cant > 100000 then
      raise exception 'La cantidad de «%» va de más de 0 en adelante.', o.nombre using errcode = 'P0001';
    end if;
    i := null; d := null; v_alta := false;
    if o.insumo_id is not null then select * into i from public.insumos where id = o.insumo_id; end if;
    if jsonb_typeof(e->'destino') = 'number' then
      select * into d from public.franq_insumos where id = (e->>'destino')::bigint and company_id = p_destino and activo;
      if d.id is null then
        raise exception 'El artículo elegido no está en la lista de la sucursal que recibe.' using errcode = 'P0001';
      end if;
    else
      if o.insumo_id is not null then
        select * into d from public.franq_insumos where company_id = p_destino and insumo_id = o.insumo_id and activo;
      end if;
      if d.id is null then
        select * into d from public.franq_insumos
        where company_id = p_destino and activo and lower(nombre) = lower(o.nombre);
      end if;
      if d.id is null then
        select * into d from public.franq_insumos
        where company_id = p_destino and not activo
          and (insumo_id = o.insumo_id or lower(nombre) = lower(o.nombre))
        order by (insumo_id is not distinct from o.insumo_id) desc, id desc limit 1;
        if d.id is not null then
          begin
            update public.franq_insumos set activo = true, actualizado_por = auth.uid(), actualizado_en = now()
            where id = d.id returning * into d;
          exception when unique_violation then
            raise exception 'La sucursal que recibe ya tiene un artículo parecido a «%»; elígelo a mano.', o.nombre
              using errcode = 'P0001';
          end;
          v_alta := true;
        end if;
      end if;
      if d.id is null then
        begin
          insert into public.franq_insumos (company_id, insumo_id, nombre, unidad, orden, activo, origen, categoria,
                                            conteo_diario, creado_por)
          values (p_destino, o.insumo_id, o.nombre, o.unidad,
                  (select coalesce(max(orden), 0) + 1 from public.franq_insumos where company_id = p_destino), true,
                  'traspaso', o.categoria, false, auth.uid())
          returning * into d;
        exception when unique_violation then
          raise exception 'La sucursal que recibe ya tiene un artículo parecido a «%»; elígelo a mano.', o.nombre
            using errcode = 'P0001';
        end;
        v_alta := true;
      end if;
    end if;
    -- Unidades: igual → 1; si no, por el insumo de Costeo de cualquiera de las dos (kg ↔ g, paquete ↔ pieza…).
    -- Incompatibles = error.
    if translate(lower(btrim(d.unidad)), 'áéíóú', 'aeiou') = translate(lower(btrim(o.unidad)), 'áéíóú', 'aeiou') then
      v_factor := 1;
    else
      v_f_o := null; v_f_d := null;
      if i.id is null and d.insumo_id is not null then select * into i from public.insumos where id = d.insumo_id; end if;
      if i.id is not null and (d.insumo_id is null or d.insumo_id = i.id) then
        v_f_o := public.franq_traspaso_factor(o.unidad, i.unidad::text, i.presentacion);
        v_f_d := public.franq_traspaso_factor(d.unidad, i.unidad::text, i.presentacion);
      end if;
      if v_f_o is null or v_f_d is null then
        raise exception '«%» se cuenta en % aquí y en % en la otra sucursal; no se pueden convertir.',
          o.nombre, o.unidad, d.unidad using errcode = 'P0001';
      end if;
      v_factor := v_f_o / v_f_d;
    end if;
    v_cd := round(v_cant * v_factor, 4);
    if v_cd <= 0 or v_cd > 100000 then
      raise exception '«%» son % % en la otra sucursal; manda una cantidad entre 0 y 100,000 en su unidad.',
        o.nombre, v_cd, d.unidad using errcode = 'P0001';
    end if;
    v_orden := v_orden + 1;
    insert into public.franq_traspaso_lineas (traspaso_id, company_id, destino_id, orden, insumo_id, insumo_destino_id,
                                              nombre, unidad, nombre_destino, unidad_destino, cantidad, factor,
                                              cantidad_destino, alta_destino)
    values (v_id, p_company, p_destino, v_orden, o.id, d.id, o.nombre, o.unidad, d.nombre, d.unidad, v_cant, v_factor,
            v_cd, v_alta)
    returning id into v_linea;
    -- Costo por unidad de la que envía: el suyo; si no, Costeo de su ciudad; si no, Costeo general.
    v_costo := null; v_fuente := 'sin-costo';
    select k.costo into v_costo from public.franq_insumo_costos k
    where k.company_id = p_company and k.insumo_id = o.id order by k.id desc limit 1;
    if v_costo is not null then
      v_fuente := 'sucursal';
    elsif i.id is not null and (o.insumo_id is null or o.insumo_id = i.id) then
      v_f_o := public.franq_traspaso_factor(o.unidad, i.unidad::text, i.presentacion);
      if v_f_o is not null then
        -- Costeo de su ciudad = los costos propios de la sucursal base (Essentia en GDL), aunque esta tenga otros.
        select b.company_id into v_base from public.sucursales_ciudades c
        join public.sucursales_costeo_base b on b.ciudad = c.ciudad where c.company_id = p_company;
        if v_base is not null then
          select p.costo_unitario * v_f_o into v_costo from public.sucursales_costeo_precios(v_base) p
          where p.insumo_id = i.id and p.base = v_base;
        end if;
        if v_costo is not null then
          v_fuente := 'ciudad';
        elsif i.costo_unitario is not null then
          v_costo := i.costo_unitario * v_f_o; v_fuente := 'costeo';
        end if;
      end if;
    end if;
    insert into public.franq_traspaso_costos (linea_id, company_id, destino_id, costo_unitario, fuente)
    values (v_linea, p_company, p_destino, round(v_costo, 4), v_fuente);
  end loop;
  return v_id;
end $$;

-- 5. Recibir (cualquier rol de la que recibe). p_recibido = [{linea, recibido}] en la unidad de la que recibe.
create function public.franq_traspaso_recibir(p_company integer, p_traspaso bigint, p_recibido jsonb,
                                              p_observacion text, p_barista bigint, p_dispositivo text)
returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare q record; t public.franq_traspasos; v_id bigint; v_obs text := nullif(btrim(coalesce(p_observacion, '')), '');
  v_dif boolean := false; lin record; v_rec numeric; v_el jsonb; v_filas jsonb := '[]'::jsonb;
begin
  select * into q from public.franq_quien(p_company, p_barista);
  perform pg_advisory_xact_lock(hashtextextended('franq_traspaso:' || p_traspaso, 0));
  select * into t from public.franq_traspasos where id = p_traspaso;
  if t.id is null or t.destino_id <> p_company then
    raise exception 'Ese traspaso no es para esta sucursal.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.franq_traspaso_cancelaciones where traspaso_id = p_traspaso) then
    raise exception 'Ese traspaso se canceló.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.franq_traspaso_recepciones where traspaso_id = p_traspaso) then
    raise exception 'Este traspaso ya se recibió.' using errcode = 'P0001';
  end if;
  if jsonb_typeof(coalesce(p_recibido, 'null'::jsonb)) <> 'array' then
    raise exception 'Recepción inválida.' using errcode = 'P0001';
  end if;
  for lin in select * from public.franq_traspaso_lineas where traspaso_id = p_traspaso order by orden loop
    v_rec := null; v_el := null;
    select x into v_el from jsonb_array_elements(p_recibido) x
    where jsonb_typeof(x->'linea') = 'number' and (x->>'linea')::bigint = lin.id limit 1;
    if jsonb_typeof(v_el->'recibido') = 'number' then v_rec := (v_el->>'recibido')::numeric; end if;
    if v_rec is null or v_rec < 0 then
      raise exception 'Escribe lo que llegó de cada renglón (0 si no llegó).' using errcode = 'P0001';
    end if;
    if v_rec > lin.cantidad_destino then
      raise exception 'De «%» llegó más de lo que se envió (%). Revisa la cantidad.', lin.nombre_destino,
        lin.cantidad_destino using errcode = 'P0001';
    end if;
    if v_rec <> lin.cantidad_destino then v_dif := true; end if;
    v_filas := v_filas || jsonb_build_object('linea_id', lin.id, 'recibido', v_rec);
  end loop;
  if v_dif and char_length(coalesce(v_obs, '')) < 3 then
    raise exception 'Explica qué pasó con lo que llegó distinto.' using errcode = 'P0001';
  end if;
  insert into public.franq_traspaso_recepciones (traspaso_id, company_id, destino_id, completo, observacion,
                                                 barista_id, nombre, registrado_por, sesion, dispositivo)
  values (p_traspaso, t.company_id, t.destino_id, not v_dif, v_obs, q.o_barista, q.o_nombre, auth.uid(),
          auth.jwt()->>'session_id', left(p_dispositivo, 300))
  returning id into v_id;
  insert into public.franq_traspaso_recibido (recepcion_id, linea_id, company_id, destino_id, recibido)
  select v_id, x.linea_id, t.company_id, t.destino_id, x.recibido
  from jsonb_to_recordset(v_filas) x(linea_id bigint, recibido numeric);
  -- Lo que llegó entra al inventario aunque el artículo se hubiera dado de baja mientras venía.
  perform public.franq_traspaso_activar(l.insumo_destino_id)
  from public.franq_traspaso_lineas l join public.franq_traspaso_recibido r on r.linea_id = l.id
  where l.traspaso_id = t.id and r.recibido > 0;
  insert into public.franq_entradas (company_id, dia, insumo_id, cantidad, origen, traspaso_id, nombre, barista_id,
                                     registrado_por, sesion, dispositivo)
  select t.destino_id, public.franq_dia_operacion(now()), l.insumo_destino_id, r.recibido, 'traspaso', t.id,
         q.o_nombre, q.o_barista, auth.uid(), auth.jwt()->>'session_id', left(p_dispositivo, 300)
  from public.franq_traspaso_lineas l join public.franq_traspaso_recibido r on r.linea_id = l.id
  where l.traspaso_id = t.id and r.recibido > 0
  order by l.orden;
  return v_id;
end $$;

-- 6. Cancelar (la gerencia que envía, antes de que se reciba): lo enviado regresa a su inventario ahora.
create function public.franq_traspaso_cancelar(p_company integer, p_traspaso bigint, p_motivo text,
                                               p_dispositivo text)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare q record; t public.franq_traspasos; v_motivo text := btrim(coalesce(p_motivo, ''));
begin
  if not public.franq_es_gestor(p_company) then
    raise exception 'Solo el gerente o el franquiciatario cancelan traspasos.' using errcode = '42501';
  end if;
  select * into q from public.franq_quien(p_company, null);
  perform pg_advisory_xact_lock(hashtextextended('franq_traspaso:' || p_traspaso, 0));
  select * into t from public.franq_traspasos where id = p_traspaso;
  if t.id is null or t.company_id <> p_company then
    raise exception 'Ese traspaso no lo envió esta sucursal.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.franq_traspaso_recepciones where traspaso_id = p_traspaso) then
    raise exception 'Ese traspaso ya se recibió; no se cancela.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.franq_traspaso_cancelaciones where traspaso_id = p_traspaso) then
    raise exception 'Ese traspaso ya estaba cancelado.' using errcode = 'P0001';
  end if;
  if char_length(v_motivo) not between 3 and 300 then
    raise exception 'Escribe por qué se cancela.' using errcode = 'P0001';
  end if;
  insert into public.franq_traspaso_cancelaciones (traspaso_id, company_id, destino_id, motivo, nombre, registrado_por)
  values (p_traspaso, t.company_id, t.destino_id, v_motivo, q.o_nombre, auth.uid());
  perform public.franq_traspaso_activar(l.insumo_id) from public.franq_traspaso_lineas l where l.traspaso_id = t.id;
  -- Lo que este traspaso dio de alta (o reactivó) en la que recibe y nadie ha usado desde entonces vuelve a la baja.
  update public.franq_insumos f set activo = false, actualizado_por = auth.uid(), actualizado_en = now()
  from public.franq_traspaso_lineas l
  where l.traspaso_id = t.id and l.alta_destino and f.id = l.insumo_destino_id and f.activo
    and not exists (select 1 from public.franq_entradas e where e.insumo_id = f.id and e.registrado_en >= l.registrado_en)
    and not exists (select 1 from public.franq_conteos c where c.insumo_id = f.id and c.registrado_en >= l.registrado_en)
    and not exists (select 1 from public.franq_mermas m where m.insumo_id = f.id and m.registrado_en >= l.registrado_en)
    and not exists (select 1 from public.franq_traspaso_lineas o where o.insumo_destino_id = f.id
                    and o.traspaso_id <> t.id
                    and not exists (select 1 from public.franq_traspaso_cancelaciones k where k.traspaso_id = o.traspaso_id));
  insert into public.franq_entradas (company_id, dia, insumo_id, cantidad, origen, traspaso_id, nota, nombre,
                                     registrado_por, sesion, dispositivo)
  select t.company_id, public.franq_dia_operacion(now()), l.insumo_id, l.cantidad, 'traspaso', t.id,
         'Traspaso cancelado', q.o_nombre, auth.uid(), auth.jwt()->>'session_id', left(p_dispositivo, 300)
  from public.franq_traspaso_lineas l where l.traspaso_id = t.id order by l.orden;
end $$;

-- 7. Resolver lo que quedó en tránsito (la gerencia que envía): 'regreso' entra de nuevo a su inventario (en su
--    unidad); 'perdida' solo queda registrado (ya se había descontado al enviar).
create function public.franq_traspaso_resolver(p_company integer, p_linea bigint, p_resultado text, p_nota text,
                                               p_dispositivo text)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare q record; l public.franq_traspaso_lineas; v_rec numeric; v_transito numeric; v_nota text;
begin
  if not public.franq_es_gestor(p_company) then
    raise exception 'Solo el gerente o el franquiciatario resuelven diferencias.' using errcode = '42501';
  end if;
  select * into q from public.franq_quien(p_company, null);
  if p_resultado not in ('regreso', 'perdida') then raise exception 'Resultado inválido.' using errcode = 'P0001'; end if;
  select * into l from public.franq_traspaso_lineas where id = p_linea;
  if l.id is null or l.company_id <> p_company then
    raise exception 'Ese renglón no lo envió esta sucursal.' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('franq_traspaso:' || l.traspaso_id, 0));
  select recibido into v_rec from public.franq_traspaso_recibido where linea_id = p_linea;
  if v_rec is null then raise exception 'Ese traspaso aún no se recibe.' using errcode = 'P0001'; end if;
  if exists (select 1 from public.franq_traspaso_resoluciones where linea_id = p_linea) then
    raise exception 'Esa diferencia ya se resolvió.' using errcode = 'P0001';
  end if;
  if l.cantidad_destino - v_rec <= 0 then raise exception 'Ese renglón llegó completo.' using errcode = 'P0001'; end if;
  -- En la unidad de la que envía, desde lo que salió (si no llegó nada, regresa exacto lo enviado).
  v_transito := case when v_rec = 0 then l.cantidad else round(l.cantidad - v_rec / l.factor, 4) end;
  if v_transito <= 0 then raise exception 'Ese renglón llegó completo.' using errcode = 'P0001'; end if;
  v_nota := nullif(btrim(coalesce(p_nota, '')), '');
  insert into public.franq_traspaso_resoluciones (linea_id, company_id, destino_id, resultado, cantidad, nota, nombre,
                                                  registrado_por)
  values (p_linea, l.company_id, l.destino_id, p_resultado, v_transito, left(v_nota, 300), q.o_nombre, auth.uid());
  if p_resultado = 'regreso' then
    perform public.franq_traspaso_activar(l.insumo_id);
    insert into public.franq_entradas (company_id, dia, insumo_id, cantidad, origen, traspaso_id, nota, nombre,
                                       registrado_por, sesion, dispositivo)
    values (l.company_id, public.franq_dia_operacion(now()), l.insumo_id, v_transito, 'traspaso', l.traspaso_id,
            'Regresó de un traspaso', q.o_nombre, auth.uid(), auth.jwt()->>'session_id', left(p_dispositivo, 300));
  end if;
end $$;

-- 8. Traspasos abiertos (sin recibir, o con diferencias sin resolver) de cualquier fecha: la pantalla y el Panel los
--    leen aunque pasen de la ventana de DIAS_TRASPASOS. Con la RLS de quien consulta.
create view public.franq_traspasos_abiertos with (security_invoker = true) as
select t.id, t.company_id, t.destino_id
from public.franq_traspasos t
where not exists (select 1 from public.franq_traspaso_cancelaciones k where k.traspaso_id = t.id)
  and (not exists (select 1 from public.franq_traspaso_recepciones r where r.traspaso_id = t.id)
       or exists (select 1 from public.franq_traspaso_lineas l
                  join public.franq_traspaso_recibido x on x.linea_id = l.id
                  where l.traspaso_id = t.id and x.recibido < l.cantidad_destino
                    and not exists (select 1 from public.franq_traspaso_resoluciones s where s.linea_id = l.id)));
revoke all on public.franq_traspasos_abiertos from anon, authenticated;
grant select on public.franq_traspasos_abiertos to authenticated;

do $$
declare f text;
begin
  foreach f in array array[
    'franq_traspaso_enviar(integer, integer, jsonb, text, uuid, text)',
    'franq_traspaso_recibir(integer, bigint, jsonb, text, bigint, text)',
    'franq_traspaso_cancelar(integer, bigint, text, text)',
    'franq_traspaso_resolver(integer, bigint, text, text, text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
revoke all on function public.franq_entradas_traspaso_guardia() from public, anon, authenticated;

notify pgrst, 'reload schema';
