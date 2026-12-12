-- Laporan retensi, perpanjangan, dan tingkat klaim per paket.
-- Aktif pada tanggal d: bukan batal, mulai <= d, belum berakhir, dan belum ditutup lebih awal.
CREATE FUNCTION report_packages(p_from date, p_to date)
RETURNS TABLE (package_id uuid, package text, has_quota boolean, holders bigint, ended bigint, renewed bigint,
               eligible bigint, claimers bigint, claims bigint)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT p.id, p.name,
    EXISTS (SELECT 1 FROM package_versions pv JOIN benefit_blocks bb ON bb.package_version_id = pv.id
            WHERE pv.package_id = p.id AND bb.type = 'claim_quota'),
    -- pemegang aktif di akhir rentang
    (SELECT count(DISTINCT a.member_id) FROM assignments a
      WHERE a.package_id = p.id AND a.status <> 'cancelled' AND a.start_date <= p_to
        AND (a.end_date IS NULL OR a.end_date >= p_to)
        AND (a.closed_at IS NULL OR (a.closed_at AT TIME ZONE 'Asia/Jakarta')::date >= p_to)),
    -- paket yang berakhir di rentang, dan berapa yang disambung paket yang sama
    (SELECT count(*) FROM assignments a
      WHERE a.package_id = p.id AND a.status IN ('active', 'expired', 'ended')
        AND a.end_date BETWEEN p_from AND p_to),
    (SELECT count(*) FROM assignments a
      WHERE a.package_id = p.id AND a.status IN ('active', 'expired', 'ended')
        AND a.end_date BETWEEN p_from AND p_to
        AND EXISTS (SELECT 1 FROM assignments n WHERE n.member_id = a.member_id AND n.package_id = a.package_id
                      AND n.id <> a.id AND n.status <> 'cancelled' AND n.start_date > a.end_date)),
    -- tingkat klaim: dari paket yang berlaku di rentang, berapa yang dipakai minimal sekali
    (SELECT count(*) FROM assignments a
      WHERE a.package_id = p.id AND a.status <> 'cancelled' AND a.start_date <= p_to
        AND (a.end_date IS NULL OR a.end_date >= p_from)),
    (SELECT count(DISTINCT u.assignment_id) FROM usage_logs u JOIN assignments a ON a.id = u.assignment_id
      WHERE a.package_id = p.id AND u.kind = 'claim' AND u.result = 'success' AND u.cancelled_at IS NULL
        AND u.local_date BETWEEN p_from AND p_to),
    (SELECT count(*) FROM usage_logs u JOIN assignments a ON a.id = u.assignment_id
      WHERE a.package_id = p.id AND u.kind = 'claim' AND u.result = 'success' AND u.cancelled_at IS NULL
        AND u.local_date BETWEEN p_from AND p_to)
  FROM packages p WHERE p.status <> 'draft' ORDER BY p.name;
$$;

-- Retensi: member yang punya paket aktif di awal rentang, berapa yang masih punya di akhir rentang.
CREATE FUNCTION report_retention(p_from date, p_to date) RETURNS TABLE (base bigint, kept bigint)
LANGUAGE sql STABLE SET search_path = public AS $$
  WITH act AS (
    SELECT a.member_id, d.d FROM assignments a
    CROSS JOIN (VALUES (p_from), (p_to)) AS d(d)
    WHERE a.status <> 'cancelled' AND a.start_date <= d.d AND (a.end_date IS NULL OR a.end_date >= d.d)
      AND (a.closed_at IS NULL OR (a.closed_at AT TIME ZONE 'Asia/Jakarta')::date >= d.d)
  )
  SELECT count(DISTINCT s.member_id), count(DISTINCT e.member_id)
  FROM act s LEFT JOIN act e ON e.member_id = s.member_id AND e.d = p_to
  WHERE s.d = p_from;
$$;

REVOKE ALL ON FUNCTION report_packages(date, date), report_retention(date, date) FROM PUBLIC, anon, authenticated;
