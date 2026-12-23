-- =============================================================================
-- Relatórios da Agenda (SST e Saúde) com fotos comprimidas no Supabase Storage
-- Execute no SQL Editor do Supabase. Script idempotente (pode rodar mais de 1x).
-- =============================================================================

-- 1. Tabela principal de relatórios da agenda
CREATE TABLE IF NOT EXISTS public.agenda_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  training_id uuid REFERENCES public.trainings(id) ON DELETE SET NULL,
  company_id uuid REFERENCES public.companies(id) ON DELETE SET NULL,
  report_title text NOT NULL DEFAULT 'RELATÓRIO DE AÇÕES DE SST',
  report_number text,
  report_date text,
  event_date date,
  company_name text,
  site_name text,
  observation text,
  technician_name text,
  technician_role text,
  technician_register text,
  -- Guarda metadados das ações e apenas o caminho/URL das fotos no Storage (sem base64)
  actions jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Índices para chaves estrangeiras e ordenação
CREATE INDEX IF NOT EXISTS idx_agenda_reports_training_id
  ON public.agenda_reports (training_id);

CREATE INDEX IF NOT EXISTS idx_agenda_reports_company_id
  ON public.agenda_reports (company_id);

CREATE INDEX IF NOT EXISTS idx_agenda_reports_created_at
  ON public.agenda_reports (created_at DESC);

-- 3. Trigger para atualizar updated_at automaticamente
CREATE OR REPLACE FUNCTION public.set_agenda_reports_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_agenda_reports_updated_at ON public.agenda_reports;
CREATE TRIGGER trg_agenda_reports_updated_at
  BEFORE UPDATE ON public.agenda_reports
  FOR EACH ROW
  EXECUTE FUNCTION public.set_agenda_reports_updated_at();

-- 4. Row Level Security (RLS)
ALTER TABLE public.agenda_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "agenda_reports_select_authenticated" ON public.agenda_reports;
CREATE POLICY "agenda_reports_select_authenticated"
  ON public.agenda_reports
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) IS NOT NULL);

DROP POLICY IF EXISTS "agenda_reports_insert_authenticated" ON public.agenda_reports;
CREATE POLICY "agenda_reports_insert_authenticated"
  ON public.agenda_reports
  FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) IS NOT NULL);

DROP POLICY IF EXISTS "agenda_reports_update_authenticated" ON public.agenda_reports;
CREATE POLICY "agenda_reports_update_authenticated"
  ON public.agenda_reports
  FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) IS NOT NULL)
  WITH CHECK ((select auth.uid()) IS NOT NULL);

DROP POLICY IF EXISTS "agenda_reports_delete_authenticated" ON public.agenda_reports;
CREATE POLICY "agenda_reports_delete_authenticated"
  ON public.agenda_reports
  FOR DELETE
  TO authenticated
  USING ((select auth.uid()) IS NOT NULL);

-- 5. Garantir bucket "documents" e políticas na pasta agenda-reports/
INSERT INTO storage.buckets (id, name, public)
VALUES ('documents', 'documents', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "agenda_reports_storage_select" ON storage.objects;
CREATE POLICY "agenda_reports_storage_select"
  ON storage.objects
  FOR SELECT
  TO public
  USING (bucket_id = 'documents' AND (storage.foldername(name))[1] = 'agenda-reports');

DROP POLICY IF EXISTS "agenda_reports_storage_insert" ON storage.objects;
CREATE POLICY "agenda_reports_storage_insert"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'documents'
    AND (storage.foldername(name))[1] = 'agenda-reports'
    AND (select auth.uid()) IS NOT NULL
  );

DROP POLICY IF EXISTS "agenda_reports_storage_delete" ON storage.objects;
CREATE POLICY "agenda_reports_storage_delete"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'documents'
    AND (storage.foldername(name))[1] = 'agenda-reports'
    AND (select auth.uid()) IS NOT NULL
  );
