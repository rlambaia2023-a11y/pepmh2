-- v7: salas e teleconsultas podem usar um link próprio do Google Meet
ALTER TABLE salas_mentoria ADD COLUMN IF NOT EXISTS link_externo TEXT;
ALTER TABLE atendimentos_teleconsulta ADD COLUMN IF NOT EXISTS link_video TEXT;
