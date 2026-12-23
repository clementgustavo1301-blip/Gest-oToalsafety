-- Relatórios da Agenda (SST e Saúde)
-- Reaproveita a própria tabela `public.trainings` (sem criar tabela nova)
-- As fotos comprimidas (via `browser-image-compression`) ficam no bucket
-- existente `documents`, dentro da pasta `agenda-reports/<training_id>/`.
-- O campo `report_data` guarda apenas os textos e o caminho/URL das fotos (sem base64).

ALTER TABLE public.trainings
  ADD COLUMN IF NOT EXISTS report_data jsonb;
