-- Libri Store: produto Premium de casamento, conforme proposta editorial aprovada.
-- Capacidade de 500 unidades (5 pontos) é uma hipótese conservadora para homologação,
-- comparável ao convite cinematográfico interativo de R$190. Confirmar antes do deploy.
-- A migração é aditiva: não modifica nenhum preço, pedido ou configuração existente.
INSERT INTO v2_products(code,slug,name,short_description,pricing_mode,active,sort_order,config_json)
VALUES('premium','premium-casamento','Premium','Abertura em envelope com monograma e convite contínuo com acessos interativos.','fixed',1,80,'{"includedInteractiveResources":3,"musicOptionalIncluded":true,"envelopeMonogramIncluded":true,"continuousNavigation":true,"eventTypes":["wedding"]}');
INSERT INTO v2_product_variants(product_id,code,label,scene_count,price_cents,points_units,is_default,active,sort_order,config_json)
SELECT id,'premium_default','Padrão',NULL,19000,500,1,1,1,'{}' FROM v2_products WHERE code='premium';
