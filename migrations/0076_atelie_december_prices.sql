-- Approved 10 December 2026. Future quotes only; no order, payment or delivery changes.
UPDATE v3_atelie_packages
SET price_cents=CASE code WHEN 'essencia' THEN 14900 WHEN 'encanto' THEN 24900 WHEN 'universo' THEN 39900 END
WHERE scope_approved=1 AND code IN ('essencia','encanto','universo');
-- The terms and scope are unchanged, so preserve their existing version.
UPDATE v2_product_variants
SET price_cents=(SELECT a.price_cents FROM v3_atelie_packages a WHERE 'atelie_'||a.code||'_default'=v2_product_variants.code),
    updated_at=datetime('now')
WHERE code IN ('atelie_essencia_default','atelie_encanto_default','atelie_universo_default')
  AND EXISTS(SELECT 1 FROM v3_atelie_packages a WHERE 'atelie_'||a.code||'_default'=v2_product_variants.code AND a.scope_approved=1);
