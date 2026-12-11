-- View member_status harus memakai hak pemanggil (bukan pembuat view),
-- supaya tidak membocorkan data member lewat Data API walau RLS aktif.
ALTER VIEW public.member_status SET (security_invoker = true);
REVOKE ALL ON public.member_status FROM anon, authenticated;
