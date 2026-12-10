-- Programa de indicação aprovado: 5% para novas indicações.
-- Preserva cupons já emitidos e pedidos, pagamentos e prêmios contratados.
INSERT INTO v2_settings(key,value)
VALUES('v3_referral_program','{"discountType":"percent","discountValue":5,"maxUses":10}')
ON CONFLICT(key) DO UPDATE SET value=json_object('discountType','percent','discountValue',5,'maxUses',CASE WHEN json_valid(v2_settings.value) THEN CASE WHEN json_type(v2_settings.value,'$.maxUses')='integer' AND json_extract(v2_settings.value,'$.maxUses') BETWEEN 1 AND 1000000 THEN json_extract(v2_settings.value,'$.maxUses') ELSE 10 END ELSE 10 END);
-- Encerra novas participações, sem excluir registros ou alterar benefícios anteriores.
INSERT INTO v2_black_libri_audit(action_code,target_code,before_json,after_json,created_at)
SELECT 'campaign_configuration',NULL,json_object('admin_enabled',admin_enabled),json_object('admin_enabled',0,'reason','Encerramento autorizado da Black Libri'),strftime('%Y-%m-%dT%H:%M:%fZ','now')
FROM v2_black_libri_campaign_state WHERE id=1 AND admin_enabled=1;
UPDATE v2_black_libri_campaign_state SET admin_enabled=0,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=1 AND admin_enabled=1;
