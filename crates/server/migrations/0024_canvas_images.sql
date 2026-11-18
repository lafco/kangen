-- Imagens no canvas: um nó `image` com arquivo enviado, tamanho próprio e
-- ordem de sobreposição.
--
-- `z` ordena todos os nós do canvas (menor = mais atrás). Imagens ficam numa
-- camada abaixo dos cards, notas e traços, então servem de mapa/fundo, e entre
-- si a ordem é livre (mapa atrás, personagem no meio, item na frente).

ALTER TABLE canvas_nodes ADD COLUMN image_url text NOT NULL DEFAULT '';
ALTER TABLE canvas_nodes ADD COLUMN width double precision NOT NULL DEFAULT 0;
ALTER TABLE canvas_nodes ADD COLUMN height double precision NOT NULL DEFAULT 0;
ALTER TABLE canvas_nodes ADD COLUMN z double precision NOT NULL DEFAULT 0;

ALTER TABLE canvas_nodes DROP CONSTRAINT canvas_nodes_kind;
ALTER TABLE canvas_nodes ADD CONSTRAINT canvas_nodes_kind CHECK (
    (kind = 'card' AND task_id IS NOT NULL) OR
    (kind IN ('note', 'image') AND task_id IS NULL)
);

-- Imagem sem arquivo não é imagem.
ALTER TABLE canvas_nodes ADD CONSTRAINT canvas_nodes_image_url CHECK (
    kind <> 'image' OR image_url <> ''
);

-- Tamanho positivo em imagens.
ALTER TABLE canvas_nodes ADD CONSTRAINT canvas_nodes_image_size CHECK (
    kind <> 'image' OR (width > 0 AND height > 0)
);

CREATE INDEX canvas_nodes_canvas_z_idx ON canvas_nodes (canvas_id, z);
