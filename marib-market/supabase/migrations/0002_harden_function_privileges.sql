-- تقوية الصلاحيات: وظائف المشغّلات (triggers) لا تُستدعى عبر API
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.guard_profile_role() from public, anon, authenticated;
revoke execute on function public.guard_shop_write() from public, anon, authenticated;

-- ثبّت search_path لوظيفة المخزون
alter function public.sync_product_stock() set search_path = public;

-- وظائف الصلاحيات (is_admin, owns_shop, order_is_mine, order_touches_my_shop, current_role_is)
-- تبقى قابلة للتنفيذ عمداً لأن سياسات RLS تستدعيها بصلاحية المستخدم الحالي.
