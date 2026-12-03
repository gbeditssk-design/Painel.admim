# BLOXFIRE ADMIN: guia para Android (sem terminal)

Proprietário (OWNER): **Gbeditssk@gmail.com**. Usa o **Chrome** no telemóvel em todos os passos.

## O que protege o painel
- O login é Google real (Firebase Authentication). O servidor valida o token em cada pedido.
- A lista de administradores fica na coleção `adminUsers` do Firestore, que só o servidor lê e escreve.
- O proprietário é criado sozinho no arranque, a partir de `OWNER_EMAIL`. Só esse email, a entrar com Google, é proprietário.
- Só o proprietário cria administradores. A permissão `manageAdmins` nunca é dada a mais ninguém.
- Alterar o frontend não dá acesso: o servidor ignora o que o navegador diz sobre permissões.

## Passo 1: Firebase Console (projeto bloxfiree-a35aa)
1. **Authentication → Sign-in method → Google → Ativar.** Escolhe o email de suporte e guarda.
2. **Definições do projeto (engrenagem) → Contas de serviço → Gerar nova chave privada.** Descarrega o ficheiro `.json`.
   - É a chave secreta do servidor. **Nunca** a ponhas no GitHub nem a envies a ninguém.
   - Abre o ficheiro com a app Ficheiros ou um editor de texto, seleciona tudo e copia (vais colá-lo no Render no Passo 3).
3. **Firestore Database → Regras.** Confirma que existe este bloco dentro de `match /databases/{database}/documents { ... }`:
   ```
   match /adminUsers/{doc=**}        { allow read, write: if false; }
   match /adminTransactions/{doc=**} { allow read, write: if false; }
   match /adminAuditLogs/{doc=**}    { allow read, write: if false; }
   match /adminStats/{doc=**}        { allow read, write: if false; }
   match /skinCatalog/{doc}          { allow read: if true; allow write: if false; }
   ```
   - Não apagues as regras que o teu jogo já usa. Só junta estas linhas e carrega em **Publicar**.
   - Atenção: se existir uma regra geral como `match /{document=**} { allow ... if true }`, ela anula estas. Remove-a ou restringe-a.

## Passo 2: GitHub
1. Cria um repositório **privado** chamado `bloxfire-admin`.
2. Descompacta o ZIP no telemóvel (app Ficheiros → tocar no ZIP → Extrair).
3. No Chrome, ativa **Site para computador** (menu ⋮). Depois carrega os ficheiros pasta a pasta, abrindo estes endereços (troca `O_TEU_USER`):

| Endereço a abrir | Ficheiros a carregar |
|---|---|
| `github.com/O_TEU_USER/bloxfire-admin/upload/main` | `package.json`, `render.yaml`, `README.md`, `GUIA_ANDROID.md`, `firestore.rules.example` |
| `.../upload/main/server` | `index.js`, `config.js`, `firebase.js`, `utils.js`, `gameAdapter.js`, `bootstrapOwner.js` |
| `.../upload/main/server/middleware` | `auth.js` |
| `.../upload/main/server/routes` | `admins.js`, `catalog.js`, `history.js`, `players.js`, `rewards.js`, `stats.js` |
| `.../upload/main/public` | `index.html` |
| `.../upload/main/public/css` | `styles.css` |
| `.../upload/main/public/js` | `api.js`, `main.js`, `pages.js`, `ui.js` |
| `.../upload/main/scripts` | `create-owner.js`, `seed-demo.js` |

   - Em cada página: **choose your files**, seleciona os ficheiros, espera que carreguem e carrega em **Commit changes**.
   - Se o GitHub não aceitar um endereço de pasta nova, usa **Add file → Create new file**, escreve o caminho completo no nome (por exemplo `server/routes/admins.js`) e cola o conteúdo.
4. Cria também o ficheiro `.gitignore` (**Add file → Create new file**) com este conteúdo:
   ```
   node_modules/
   .env
   serviceAccount*.json
   *-firebase-adminsdk-*.json
   ```
5. Confirma que o `package.json` está na **raiz** do repositório, ao lado da pasta `server`.
6. Confirma que **não** carregaste o ficheiro `.json` da chave do Firebase.

## Passo 3: Render
1. Em render.com, escolhe **New → Blueprint** e liga a tua conta GitHub. Seleciona o repositório `bloxfire-admin`.
2. O Render lê o `render.yaml` e pede o valor de **FIREBASE_SERVICE_ACCOUNT_JSON**. Cola aí o conteúdo copiado no Passo 1.
3. Carrega em **Apply**. O primeiro arranque demora uns minutos.
4. Quando ficar **Live**, copia o endereço do serviço (algo como `https://bloxfire-admin.onrender.com`).
5. Em **Logs** deve aparecer `Proprietário criado: gbeditssk@gmail.com`. Nos arranques seguintes aparece `Proprietário OK`.
6. No plano gratuito o serviço adormece após alguns minutos sem uso. O primeiro acesso depois disso demora cerca de 1 minuto.

## Passo 4: autorizar o domínio no Firebase
**Authentication → Settings → Domínios autorizados → Adicionar domínio.** Junta `bloxfire-admin.onrender.com` (sem `https://`). Sem isto o login Google dá `auth/unauthorized-domain`.

## Passo 5: testar
1. Abre o endereço do Render no Chrome e toca em **Continuar com Google** com **Gbeditssk@gmail.com**. Deve aparecer "Proprietário" e a aba **Administradores**.
2. No Firestore, a coleção `adminUsers` deve ter um documento com `role: owner` e o teu email.
3. Entra com outro Gmail: deve ser recusado com "não está autorizado".
4. No painel, em **Administradores**, cria um administrador de teste (conta Google) e confirma que ele não vê a aba Administradores.

## Problemas comuns
| Mensagem | O que fazer |
|---|---|
| `auth/unauthorized-domain` | Passo 4 |
| `auth/operation-not-allowed` | Ativar Google (Passo 1.1) |
| `auth/popup-blocked` | Permitir pop-ups e usar o Chrome (não o browser interno de outras apps) |
| "Credenciais do Firebase em falta" nos Logs | A variável `FIREBASE_SERVICE_ACCOUNT_JSON` não foi colada |
| "inválida: não é um JSON" nos Logs | Colar o conteúdo do ficheiro inteiro, de `{` a `}` |
| "ficheiros em falta" no Render | O `package.json` não está na raiz do repositório |
| "Este email não está autorizado" para o teu Gmail | Ver os Logs: tem de aparecer a linha do proprietário. Confirma que `OWNER_EMAIL` está certo no Render (Environment) |
| 403 / `Missing or insufficient permissions` | Ativa a API do Firestore e confirma que a base de dados existe |

## Se a chave for exposta
Firebase Console → Contas de serviço → apaga a chave antiga e gera outra. Atualiza a variável no Render.

## Mudar de proprietário
Muda `OWNER_EMAIL` no Render (Environment) e guarda. O serviço reinicia sozinho e o novo email passa a ser o proprietário.
