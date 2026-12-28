# Ratão do Corte — Site & Agendamento Online

Site web responsivo desenvolvido em **HTML5 + Tailwind CSS (CDN) + JavaScript puro (ES Modules)**, integrado ao **Supabase** (PostgreSQL + Auth) para agendamento automático sem conflito de horários e painel administrativo protegido para o barbeiro.

> **Importante:** Enquanto você não preencher as chaves do Supabase em `js/config.js`, o site funciona automaticamente em **modo demonstração** (salvando agendamentos e bloqueios localmente no navegador via `localStorage`).

---

## Estrutura de Arquivos

- `index.html` — Site público da barbearia com fluxo de agendamento em 4 passos
- `admin.html` — Painel administrativo do barbeiro (protegido por login)
- `css/style.css` — Ajustes finos de estilo e tema dark/dourado
- `js/config.js` — Configurações centrais (Supabase, WhatsApp, endereço, horários)
- `js/supabase.js` — Inicialização do cliente Supabase e funções auxiliares
- `js/booking.js` — Lógica do site público e agendamento online
- `js/admin.js` — Lógica do painel do barbeiro e autenticação
- `assets/` — Imagens utilizadas no site
- `supabase_schema.sql` — Script SQL completo (tabelas, índices, trigger anti-conflito, RLS e serviços iniciais)

---

## 1. Configurar o Banco de Dados no Supabase (Gratuito)

1. Acesse [https://supabase.com](https://supabase.com), crie uma conta gratuita e clique em **New Project**.
2. Escolha um nome (ex.: `ratao-do-corte`), defina uma senha forte para o banco e selecione a região mais próxima (ex.: **South America (São Paulo)**).
3. Aguarde o projeto inicializar. No menu lateral, abra **SQL Editor** → **New query**.
4. Copie todo o conteúdo do arquivo [`supabase_schema.sql`](./supabase_schema.sql), cole no editor e clique em **Run**.
   - Isso cria as tabelas `services`, `appointments` e `blocked_slots`, ativa as políticas **RLS** de segurança (sem expor nome/telefone de outros clientes ao público), adiciona o **índice UNIQUE parcial** + **trigger anti-sobreposição** e insere os 13 serviços da barbearia.

### Criar o Login do Barbeiro (e bloquear novos cadastros públicos)

1. No menu lateral do Supabase, vá em **Authentication** → **Users** → **Add user** → **Create new user**.
2. Informe o e-mail e a senha do barbeiro (marque **Auto Confirm User**).
3. Em **Authentication** → **Sign In / Providers** (ou **Auth Settings**), desative a opção **Allow new users to sign up** para impedir que terceiros criem contas e acessem o painel.

---

## 2. Conectar o Site ao Supabase

1. No painel do Supabase, vá em **Project Settings** → **API**.
2. Copie a **Project URL** e a chave **anon public**.
3. Abra [`js/config.js`](./js/config.js) e substitua:

```js
export const SUPABASE_CONFIG = {
  url: 'https://SEU-PROJETO.supabase.co',
  anonKey: 'SUA_CHAVE_ANON_PUBLIC_AQUI',
};
```

No mesmo arquivo `js/config.js`, você também pode atualizar facilmente:
- WhatsApp (`whatsappNumber` e `whatsappDisplay`)
- Instagram (`instagramHandle` e `instagramUrl`)
- Endereço e links do Google Maps
- Dias abertos, horário de início/fim e pausa para almoço (`SCHEDULE.lunchBreak`)

---

## 3. Como Testar Localmente

Como o projeto usa ES Modules (`type="module"`), abra sempre através de um servidor local (não clique duas vezes direto no arquivo `index.html`):

- **VS Code:** instale a extensão **Live Server**, clique com o botão direito em `index.html` → **Open with Live Server**.
- **Ou via Python:** na pasta do projeto, execute `python -m http.server 5500` e acesse `http://localhost:5500`.

---

## 4. Subir no Ar de Graça

### Opção A — Netlify Drop (Mais fácil)
1. Acesse [https://app.netlify.com/drop](https://app.netlify.com/drop).
2. Arraste a pasta do projeto (contendo `index.html`, `admin.html`, `css/`, `js/` e `assets/`).
3. Em segundos você recebe um link HTTPS público.

### Opção B — Cloudflare Pages
1. Suba os arquivos para um repositório no GitHub.
2. No painel da Cloudflare, vá em **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
3. Deixe **Build command** vazio e **Build output directory** como `/` (raiz).

### Opção C — GitHub Pages
1. Suba os arquivos para um repositório público no GitHub.
2. Vá em **Settings** → **Pages** → selecione a branch `main` e a pasta `/ (root)` → **Save**.

---

## Observações de Segurança

- A chave `anon public` é feita para ficar no front-end. A segurança real vem das políticas **RLS** definidas em `supabase_schema.sql`:
  - Visitantes podem **ler** apenas serviços ativos e **inserir** novos agendamentos (`status = 'scheduled'`).
  - A consulta pública de horários ocupados é feita via função `get_booked_slots(p_date)`, que retorna somente horário e duração — **nunca** nome ou telefone de outros clientes.
  - O motivo dos bloqueios (`blocked_slots.reason`) também fica visível apenas para o barbeiro autenticado.
- **Nunca** coloque a chave `service_role` no front-end.
