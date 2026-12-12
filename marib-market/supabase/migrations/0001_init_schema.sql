-- سوق مأرب: المخطط الأساسي + سياسات Row Level Security
-- يُشغَّل في Supabase: SQL Editor أو عبر Supabase CLI

create extension if not exists pgcrypto;

-- =========================
-- الأنواع (Enums)
-- =========================
do $$ begin
  create type user_role as enum ('customer', 'shop_owner', 'admin');
exception when duplicate_object then null; end $$;

do $$ begin
  create type shop_status as enum ('pending', 'approved', 'rejected');
exception when duplicate_object then null; end $$;

do $$ begin
  create type stock_status as enum ('in_stock', 'out_of_stock');
exception when duplicate_object then null; end $$;

do $$ begin
  create type delivery_method as enum ('pickup', 'delivery');
exception when duplicate_object then null; end $$;

do $$ begin
  create type order_status as enum ('new', 'confirming', 'preparing', 'out_for_delivery', 'completed', 'cancelled');
exception when duplicate_object then null; end $$;

-- =========================
-- الملفات الشخصية (مرتبطة بـ auth.users)
-- =========================
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text not null default '',
  phone       text not null default '',
  role        user_role not null default 'customer',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- =========================
-- الأقسام (يديرها المدير من لوحة الإدارة)
-- =========================
create table if not exists public.categories (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,
  name        text not null,
  icon        text not null default '🏪',
  sort_order  integer not null default 0,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- =========================
-- المحلات
-- =========================
create table if not exists public.shops (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null references public.profiles(id) on delete cascade,
  category_id    uuid not null references public.categories(id),
  name           text not null,
  description    text not null default '',
  phone          text not null,
  whatsapp       text not null default '',
  address        text not null default '',
  lat            double precision,
  lng            double precision,
  opening_hours  jsonb not null default '{}'::jsonb,
  cover_image    text not null default '',
  status         shop_status not null default 'pending',
  visible        boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists shops_category_idx on public.shops(category_id, status, visible);
create index if not exists shops_owner_idx on public.shops(owner_id);

create table if not exists public.shop_images (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid not null references public.shops(id) on delete cascade,
  image_url   text not null,
  sort_order  integer not null default 0
);

-- =========================
-- المنتجات والخدمات
-- =========================
create table if not exists public.products (
  id              uuid primary key default gen_random_uuid(),
  shop_id         uuid not null references public.shops(id) on delete cascade,
  name            text not null,
  description     text not null default '',
  price           numeric(12,2) not null check (price >= 0),
  discount_price  numeric(12,2) check (discount_price >= 0),
  quantity        integer not null default 0 check (quantity >= 0),
  stock           stock_status not null default 'in_stock',
  image_url       text not null default '',
  active          boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists products_shop_idx on public.products(shop_id);

-- =========================
-- العناوين
-- =========================
create table if not exists public.addresses (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles(id) on delete cascade,
  label         text not null default '',
  address_text  text not null,
  lat           double precision,
  lng           double precision,
  created_at    timestamptz not null default now()
);

-- =========================
-- المفضلة وسلة المشتريات
-- =========================
create table if not exists public.favorites (
  user_id     uuid not null references public.profiles(id) on delete cascade,
  shop_id     uuid references public.shops(id) on delete cascade,
  product_id  uuid references public.products(id) on delete cascade,
  created_at  timestamptz not null default now(),
  check ((shop_id is not null) <> (product_id is not null))
);
create unique index if not exists favorites_shop_uniq on public.favorites(user_id, shop_id) where shop_id is not null;
create unique index if not exists favorites_product_uniq on public.favorites(user_id, product_id) where product_id is not null;

create table if not exists public.cart_items (
  user_id     uuid not null references public.profiles(id) on delete cascade,
  product_id  uuid not null references public.products(id) on delete cascade,
  quantity    integer not null default 1 check (quantity > 0),
  primary key (user_id, product_id)
);

-- =========================
-- الطلبات
-- =========================
create table if not exists public.orders (
  id               uuid primary key default gen_random_uuid(),
  customer_id      uuid not null references public.profiles(id),
  delivery_method  delivery_method not null,
  address_id       uuid references public.addresses(id),
  delivery_address text not null default '',
  status           order_status not null default 'new',
  total            numeric(12,2) not null default 0 check (total >= 0),
  payment_method   text not null default 'cash_on_delivery',
  notes            text not null default '',
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (delivery_method = 'pickup' or delivery_address <> '' or address_id is not null)
);
create index if not exists orders_customer_idx on public.orders(customer_id, created_at desc);

-- بنود الطلب تحفظ اسم المنتج وسعره وقت الشراء (لقطة) حتى لا تتغير السجلات بتعديل المنتج لاحقاً
create table if not exists public.order_items (
  id           uuid primary key default gen_random_uuid(),
  order_id     uuid not null references public.orders(id) on delete cascade,
  shop_id      uuid not null references public.shops(id),
  product_id   uuid references public.products(id) on delete set null,
  name         text not null,
  unit_price   numeric(12,2) not null check (unit_price >= 0),
  quantity     integer not null check (quantity > 0)
);
create index if not exists order_items_shop_idx on public.order_items(shop_id);

-- =========================
-- التقييمات
-- =========================
create table if not exists public.reviews (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  shop_id     uuid not null references public.shops(id) on delete cascade,
  rating      smallint not null check (rating between 1 and 5),
  comment     text not null default '',
  created_at  timestamptz not null default now(),
  unique (user_id, shop_id)
);

-- =========================
-- الإشعارات والإعلانات
-- =========================
create table if not exists public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  title       text not null,
  body        text not null default '',
  read        boolean not null default false,
  created_at  timestamptz not null default now()
);

create table if not exists public.ads (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  image_url   text not null default '',
  link        text not null default '',
  active      boolean not null default true,
  starts_at   timestamptz,
  ends_at     timestamptz,
  created_at  timestamptz not null default now()
);

-- =========================
-- دوال مساعدة للصلاحيات
-- =========================
create or replace function public.current_role_is(p_role user_role)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = p_role);
$$;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.current_role_is('admin');
$$;

create or replace function public.owns_shop(p_shop_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.shops where id = p_shop_id and owner_id = auth.uid());
$$;


-- دوال مساعدة للطلبات: تعمل بصلاحية المالك لتفادي تكرار RLS بين orders و order_items
create or replace function public.order_is_mine(p_order_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.orders where id = p_order_id and customer_id = auth.uid());
$$;

create or replace function public.order_touches_my_shop(p_order_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1
    from public.order_items oi
    join public.shops s on s.id = oi.shop_id
    where oi.order_id = p_order_id and s.owner_id = auth.uid()
  );
$$;

-- =========================
-- Triggers
-- =========================

-- إنشاء ملف شخصي تلقائياً عند التسجيل. الدور يُفرض دائماً كـ customer.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, phone, role)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''), coalesce(new.phone, ''), 'customer');
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- منع أي مستخدم من تغيير دوره أو تغيير حالة المحل بنفسه (المدير فقط)
create or replace function public.guard_profile_role()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.role is distinct from old.role and not public.is_admin() then
    raise exception 'لا تملك صلاحية تغيير الدور';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists profiles_guard_role on public.profiles;
create trigger profiles_guard_role
  before update on public.profiles
  for each row execute function public.guard_profile_role();

-- المحل الجديد يدخل دائماً بحالة "بانتظار المراجعة"، ولا يغيّر صاحبه الحالة أو المالك
create or replace function public.guard_shop_write()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if not public.is_admin() then
      new.status := 'pending';
      new.visible := true;
    end if;
  elsif tg_op = 'UPDATE' then
    if not public.is_admin() then
      if new.status is distinct from old.status
         or new.owner_id is distinct from old.owner_id then
        raise exception 'لا تملك صلاحية تغيير حالة المحل أو مالكه';
      end if;
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists shops_guard on public.shops;
create trigger shops_guard
  before insert or update on public.shops
  for each row execute function public.guard_shop_write();

-- المنتج يُعدّل فقط من صاحب المحل المعتمد أو المدير، ويُحدَّث حالة المخزون تلقائياً من الكمية
create or replace function public.sync_product_stock()
returns trigger
language plpgsql
as $$
begin
  new.stock := case when new.quantity > 0 then 'in_stock'::stock_status else 'out_of_stock'::stock_status end;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists products_sync_stock on public.products;
create trigger products_sync_stock
  before insert or update on public.products
  for each row execute function public.sync_product_stock();

-- =========================
-- تفعيل RLS
-- =========================
alter table public.profiles       enable row level security;
alter table public.categories     enable row level security;
alter table public.shops          enable row level security;
alter table public.shop_images    enable row level security;
alter table public.products       enable row level security;
alter table public.addresses      enable row level security;
alter table public.favorites      enable row level security;
alter table public.cart_items     enable row level security;
alter table public.orders         enable row level security;
alter table public.order_items    enable row level security;
alter table public.reviews        enable row level security;
alter table public.notifications  enable row level security;
alter table public.ads            enable row level security;

-- =========================
-- السياسات
-- =========================

-- profiles
create policy "profiles_select_own_or_admin" on public.profiles
  for select using (id = auth.uid() or public.is_admin());
create policy "profiles_update_own" on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());
create policy "profiles_admin_all" on public.profiles
  for all using (public.is_admin()) with check (public.is_admin());

-- categories: الجميع يقرأ الأقسام الفعالة، والمدير يدير الكل
create policy "categories_public_read" on public.categories
  for select using (active = true or public.is_admin());
create policy "categories_admin_write" on public.categories
  for all using (public.is_admin()) with check (public.is_admin());

-- shops: العامة ترى المحلات المعتمدة والظاهرة فقط، والمالك يرى محله، والمدير يرى الكل
create policy "shops_public_read" on public.shops
  for select using (
    (status = 'approved' and visible = true)
    or owner_id = auth.uid()
    or public.is_admin()
  );
create policy "shops_owner_insert" on public.shops
  for insert with check (owner_id = auth.uid() and public.current_role_is('shop_owner') or public.is_admin());
create policy "shops_owner_update" on public.shops
  for update using (owner_id = auth.uid() or public.is_admin())
  with check (owner_id = auth.uid() or public.is_admin());
create policy "shops_admin_delete" on public.shops
  for delete using (public.is_admin());

-- shop_images
create policy "shop_images_public_read" on public.shop_images
  for select using (
    exists (select 1 from public.shops s where s.id = shop_id and ((s.status = 'approved' and s.visible) or s.owner_id = auth.uid() or public.is_admin()))
  );
create policy "shop_images_owner_write" on public.shop_images
  for all using (public.owns_shop(shop_id) or public.is_admin())
  with check (public.owns_shop(shop_id) or public.is_admin());

-- products: تظهر للعامة فقط إن كان المحل معتمداً ومنتجها فعالاً
create policy "products_public_read" on public.products
  for select using (
    (active and exists (select 1 from public.shops s where s.id = shop_id and s.status = 'approved' and s.visible))
    or public.owns_shop(shop_id)
    or public.is_admin()
  );
create policy "products_owner_write" on public.products
  for all using (public.owns_shop(shop_id) or public.is_admin())
  with check (public.owns_shop(shop_id) or public.is_admin());

-- addresses, favorites, cart: خاصة بالمستخدم
create policy "addresses_own" on public.addresses
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "favorites_own" on public.favorites
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "cart_own" on public.cart_items
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- orders: العميل يرى طلباته ويُنشئها، وصاحب المحل يرى الطلبات التي تحوي منتجات محله
create policy "orders_read" on public.orders
  for select using (
    customer_id = auth.uid() or public.is_admin() or public.order_touches_my_shop(id)
  );
create policy "orders_customer_insert" on public.orders
  for insert with check (customer_id = auth.uid());
create policy "orders_shop_or_admin_update" on public.orders
  for update using (public.is_admin() or public.order_touches_my_shop(id))
  with check (public.is_admin() or public.order_touches_my_shop(id));
create policy "orders_customer_cancel" on public.orders
  for update using (customer_id = auth.uid() and status = 'new')
  with check (customer_id = auth.uid() and status in ('new', 'cancelled'));

-- order_items: تُدرج مع الطلب من العميل، وتُقرأ من العميل وصاحب المحل والمدير
create policy "order_items_read" on public.order_items
  for select using (
    public.owns_shop(shop_id) or public.is_admin() or public.order_is_mine(order_id)
  );
create policy "order_items_insert_by_customer" on public.order_items
  for insert with check (public.order_is_mine(order_id));

-- reviews: الكل يقرأ، والمستخدم يكتب تقييمه فقط
create policy "reviews_public_read" on public.reviews
  for select using (true);
create policy "reviews_own_write" on public.reviews
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- notifications: خاصة بالمستخدم، والمدير يرسلها
create policy "notifications_own_read" on public.notifications
  for select using (user_id = auth.uid() or public.is_admin());
create policy "notifications_own_update" on public.notifications
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "notifications_admin_insert" on public.notifications
  for insert with check (public.is_admin());

-- ads: العامة ترى الإعلانات الفعالة، والمدير يدير الكل
create policy "ads_public_read" on public.ads
  for select using (active = true or public.is_admin());
create policy "ads_admin_write" on public.ads
  for all using (public.is_admin()) with check (public.is_admin());

-- =========================
-- المزامنة الفورية (Realtime)
-- =========================
do $$ begin
  alter publication supabase_realtime add table public.shops, public.products, public.orders, public.order_items, public.notifications, public.categories, public.ads;
exception when duplicate_object then null; end $$;

-- =========================
-- بذور الأقسام العشرة المطلوبة
-- =========================
insert into public.categories (slug, name, icon, sort_order) values
  ('groceries',     'البقالات والتموينات', '🛒', 1),
  ('restaurants',   'المطاعم',              '🍽️', 2),
  ('clothing',      'الملابس والأزياء',     '👕', 3),
  ('electronics',   'الجوالات والإلكترونيات', '📱', 4),
  ('cars',          'السيارات',             '🚗', 5),
  ('real-estate',   'العقارات',             '🏠', 6),
  ('pharmacies',    'الصيدليات',            '💊', 7),
  ('professional',  'الخدمات المهنية',      '🧰', 8),
  ('appliances',    'الأجهزة المنزلية',     '🧺', 9),
  ('furniture',     'الأثاث والمفروشات',    '🛋️', 10)
on conflict (slug) do nothing;
