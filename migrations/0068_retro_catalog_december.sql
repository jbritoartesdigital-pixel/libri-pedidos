-- Catálogo aprovado em 06/12/2026. Não modificar pedidos, pagamentos ou snapshots.
ALTER TABLE v3_retrospective_packages RENAME TO v3_retro_catalog_before_0068;
CREATE TABLE v3_retrospective_packages (
 code TEXT PRIMARY KEY CHECK(code IN ('RETRO_050','RETRO_070','RETRO_100','RETRO_150','RETRO_200','RETRO_250')),
 name TEXT NOT NULL,
 max_photos INTEGER NOT NULL CHECK(max_photos > 0),
 max_videos INTEGER NOT NULL CHECK(max_videos >= 0),
 captions_included INTEGER NOT NULL DEFAULT 0 CHECK(captions_included IN (0,1)),
 price_cents INTEGER NOT NULL CHECK(price_cents > 0),
 points_units INTEGER NOT NULL CHECK(points_units > 0),
 included_json TEXT NOT NULL DEFAULT '[]',
 revision_limit INTEGER,
 minimum_production_days INTEGER NOT NULL DEFAULT 15 CHECK(minimum_production_days >= 15),
 scope_approved INTEGER NOT NULL DEFAULT 0 CHECK(scope_approved IN (0,1)),
 sale_enabled INTEGER NOT NULL DEFAULT 0 CHECK(sale_enabled IN (0,1)),
 created_at TEXT NOT NULL DEFAULT (datetime('now')),
 updated_at TEXT NOT NULL DEFAULT (datetime('now')),
 max_video_seconds INTEGER NOT NULL DEFAULT 60 CHECK(max_video_seconds>0),
 max_total_video_seconds INTEGER NOT NULL DEFAULT 180 CHECK(max_total_video_seconds>0),
 specific_terms TEXT NOT NULL DEFAULT ''
);
INSERT INTO v3_retrospective_packages SELECT * FROM v3_retro_catalog_before_0068;
DROP TABLE v3_retro_catalog_before_0068;
INSERT INTO v3_retrospective_packages
(code,name,max_photos,max_videos,captions_included,price_cents,points_units,included_json,revision_limit,minimum_production_days,scope_approved,sale_enabled,max_video_seconds,max_total_video_seconds,specific_terms)
SELECT 'RETRO_050','Mini Memórias',50,5,captions_included,8900,points_units,included_json,revision_limit,minimum_production_days,scope_approved,sale_enabled,max_video_seconds,max_total_video_seconds,replace(specific_terms,'70 fotos','50 fotos')
FROM v3_retrospective_packages WHERE code='RETRO_070';
UPDATE v3_retrospective_packages SET price_cents=11900, max_videos=5, specific_terms=replace(specific_terms,'Até 70 fotos e 10 vídeos','Até 70 fotos e 5 vídeos'), updated_at=datetime('now') WHERE code='RETRO_070';
UPDATE v3_retrospective_packages SET price_cents=16900, max_videos=7, specific_terms=replace(specific_terms,'Até 100 fotos e 10 vídeos','Até 100 fotos e 7 vídeos'), updated_at=datetime('now') WHERE code='RETRO_100';
UPDATE v3_retrospective_packages SET price_cents=23900, max_videos=10, specific_terms=replace(specific_terms,'Até 150 fotos e 10 vídeos','Até 150 fotos e 10 vídeos'), updated_at=datetime('now') WHERE code='RETRO_150';
UPDATE v3_retrospective_packages SET price_cents=30900, max_videos=10, specific_terms=replace(specific_terms,'Até 200 fotos e 10 vídeos','Até 200 fotos e 10 vídeos'), updated_at=datetime('now') WHERE code='RETRO_200';
UPDATE v3_retrospective_packages SET price_cents=37900, max_videos=10, specific_terms=replace(specific_terms,'Até 250 fotos e 10 vídeos','Até 250 fotos e 10 vídeos'), updated_at=datetime('now') WHERE code='RETRO_250';
-- Sincroniza novos orçamentos legados; preserva IDs, pontos e flags existentes.
INSERT INTO v2_addons(code,name,addon_group,price_cents,points_units,active,sort_order,config_json)
SELECT 'retro_050','Retrospectiva • 50 fotos',addon_group,8900,points_units,active,69,json_set(config_json,'$.retroPackageCode','RETRO_050','$.maxPhotos',50,'$.maxVideos',5)
FROM v2_addons WHERE code='retro_070';
UPDATE v2_addons SET price_cents=11900,config_json=json_set(config_json,'$.maxVideos',5),updated_at=datetime('now') WHERE code='retro_070' AND addon_group='retrospectiva';
UPDATE v2_addons SET price_cents=16900,config_json=json_set(config_json,'$.maxVideos',7),updated_at=datetime('now') WHERE code='retro_100' AND addon_group='retrospectiva';
UPDATE v2_addons SET price_cents=23900,config_json=json_set(config_json,'$.maxVideos',10),updated_at=datetime('now') WHERE code='retro_150' AND addon_group='retrospectiva';
UPDATE v2_addons SET price_cents=30900,config_json=json_set(config_json,'$.maxVideos',10),updated_at=datetime('now') WHERE code='retro_200' AND addon_group='retrospectiva';
UPDATE v2_addons SET price_cents=37900,config_json=json_set(config_json,'$.maxVideos',10),updated_at=datetime('now') WHERE code='retro_250' AND addon_group='retrospectiva';
