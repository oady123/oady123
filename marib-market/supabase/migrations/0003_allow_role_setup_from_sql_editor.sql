-- يسمح بتعيين الدور من SQL Editor (بلا مستخدم مسجّل) مع بقاء المنع لأي مستخدم عادي
create or replace function public.guard_profile_role()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is not null and new.role is distinct from old.role and not public.is_admin() then
    raise exception 'لا تملك صلاحية تغيير الدور';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
