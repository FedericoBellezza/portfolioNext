-- Rimozione dell'assistente di studio (0001, 0002, 0003, 0005) e di due funzioni rimaste
-- orfane delle vecchie sezioni lead. IRREVERSIBILE. Il bucket "assistant-files" va svuotato
-- ed eliminato da Supabase Storage (la cancellazione via SQL degli oggetti è bloccata).
drop function if exists public.assistant_search cascade;
drop function if exists public.assistant_search_fts cascade;
drop table if exists public.assistant_chunks, public.assistant_documents, public.assistant_folders cascade;
drop policy if exists assistant_files_select on storage.objects;
drop policy if exists assistant_files_insert on storage.objects;
drop policy if exists assistant_files_update on storage.objects;
drop policy if exists assistant_files_delete on storage.objects;
drop function if exists public.leads_set_updated_at();
drop function if exists public.pipeline_b2b_set_updated_at();
