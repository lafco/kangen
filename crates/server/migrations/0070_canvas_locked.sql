-- Cadeado do mapa: com `locked`, o canvas recusa mudanças de layout (mover,
-- redimensionar, ordem, conexões, traços e remoção). Leitura, pan, zoom,
-- abertura de cards e edição de conteúdo (texto de nota, cor, rótulo de
-- conexão) continuam liberados.
--
-- A trava é do mapa inteiro, não do nó: é uma decisão de layout do mapa, e um
-- único botão no cabeçalho evita espalhar cadeados por cada card.

ALTER TABLE canvases ADD COLUMN locked boolean NOT NULL DEFAULT false;
