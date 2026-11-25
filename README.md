# Agendamento de Laboratórios de Saúde

Sistema multiusuário em tempo real para coordenação acadêmica agendar aulas em laboratórios de saúde (**Anatomia**, **Biociências**, **Odontologia** e **Educação Física**), projetado para rodar **100% gratuito** com **GitHub + Supabase Free + Vercel Hobby + Gemini API (cota gratuita) + UptimeRobot Free**.

---

## Arquitetura

- **Frontend (SPA + PWA)**: Vite + React 19 + TypeScript + Tailwind CSS 4 + `lucide-react` + `vite-plugin-pwa`.
- **Banco, Autenticação, Storage e Tempo Real**: Supabase Free (`@supabase/supabase-js` direto no navegador protegido por Row Level Security, Postgres `postgres_changes`, Realtime Presence e bucket privado `cronogramas` com URLs assinadas e limite de 10 MB).
- **Funções Serverless (`api/`)**:
  - `api/login.ts`: verificação de PIN com `bcryptjs`, criação do administrador inicial e emissão de sessão Supabase Auth sintética.
  - `api/users.ts`: criação/edição de usuários e redefinição de PIN por administradores.
  - `api/parse-schedule.ts`: extração de texto de PDF (`pdf-parse`), Word (`mammoth`) e Excel/CSV (`xlsx`) + estruturação com `@google/genai` (`GEMINI_MODEL`, padrão `gemini-4-hydrogen`).
  - `api/health.ts`: monitoramento de saúde do app e do banco (`GET /api/health`).

---

## Passo a passo de implantação (100% gratuito)

### 1. Criar o projeto no Supabase (Free)
1. Acesse [supabase.com](https://supabase.com), crie uma conta/organização gratuita e um novo projeto.
2. No menu **SQL Editor**, execute os arquivos da pasta `supabase/` **na ordem exata**:
   1. `supabase/001_schema.sql` (tabelas, triggers de auditoria, índice único anti-conflito e RPCs transacionais)
   2. `supabase/002_rls.sql` (Row Level Security por papel: `admin`, `coordenador`, `consulta`)
   3. `supabase/003_seed.sql` (carga inicial apenas da estrutura física: setores, categorias, laboratórios e horários)
   4. `supabase/004_realtime_storage.sql` (bucket privado `cronogramas` de 10 MB e publicação `supabase_realtime`)
3. Em **Project Settings → API**, copie:
   - `Project URL` (`VITE_SUPABASE_URL` e `SUPABASE_URL`)
   - `anon public` (`VITE_SUPABASE_ANON_KEY`)
   - `service_role secret` (`SUPABASE_SERVICE_ROLE_KEY` — **nunca** expor no frontend)

### 2. Gerar chave gratuita do Gemini API
1. Acesse o Google AI Studio e gere uma `GEMINI_API_KEY` na cota gratuita.
2. Defina `GEMINI_MODEL="gemini-4-hydrogen"` (ou outro modelo Flash gratuito desejado).

### 3. Subir para o seu novo GitHub e publicar na Vercel (Hobby)
1. Crie um repositório no seu GitHub e faça push do código.
2. Na [Vercel](https://vercel.com) (plano Hobby gratuito), importe o repositório.
3. Em **Settings → Environment Variables**, adicione as 6 variáveis do `.env.example`:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `GEMINI_API_KEY`
   - `GEMINI_MODEL`
4. Faça o deploy. O arquivo `vercel.json` já configura o build do Vite e as rotas de `/api/*`.

### 4. Monitoramento no UptimeRobot (Free)
1. Crie um monitor HTTP(S) no UptimeRobot apontando para:
   `https://seu-app.vercel.app/api/health`
2. Intervalo de 5 minutos (plano Free). Retorna HTTP `200` com `{"status":"ok","db":"ok"}` quando saudável e `503` se o banco estiver inacessível.

### 5. Primeiro acesso ao sistema
1. Abra a URL do aplicativo pela primeira vez.
2. Como a tabela `app_users` começa vazia, será exibida a tela **Primeiro acesso do sistema** para cadastrar o primeiro **Administrador** (nome + PIN).
3. Após entrar, use **Menu → Cadastros e Estrutura → Usuários** para cadastrar coordenadores e perfis de consulta.

---

## Desenvolvimento local

```bash
cp .env.example .env
# Preencha as 6 variáveis no .env
npm install
npm run dev
```

O servidor local sobe na porta `3000` executando o Vite e as funções da pasta `api/`.
