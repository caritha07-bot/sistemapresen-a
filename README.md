# 📋 Sistema de Presença — Restaurante

Controle simples de presença para funcionários **sem escala fixa**: cada um registra apenas a **entrada** no dia em que trabalhou, tocando no próprio nome pelo celular (via QR code fixo na parede). O pagamento é feito toda **quarta-feira**, considerando a semana de **terça a domingo**.

## Como funciona no dia a dia

**Funcionário:**
1. Aponta a câmera do celular para o QR code colado na parede
2. Toca no próprio nome na lista
3. Pronto — aparece "✅ Presença registrada — Nome, 14:32"
4. Se tocar de novo no mesmo dia, o sistema avisa que já registrou (não duplica)

**Dono/gerente (painel `/admin`):**
- **Hoje**: vê quem já registrou presença e a que horas
- **Semana**: tabela terça→domingo com ✅ em cada dia trabalhado e total de dias. Use as setas para navegar entre semanas. **Toque numa célula** para adicionar/remover presença manualmente (correções ficam marcadas como "manual")
- **Fechamento**: na quarta-feira, clique em **"Gerar fechamento"** — mostra a última semana completa (terça a domingo) com dias trabalhados e, se o funcionário tiver diária cadastrada, o total a pagar (dias × diária). Dá para **exportar CSV** (abre direto no Excel)
- **Funcionários**: adicionar, editar nome, definir diária e desativar (nunca deleta — o histórico é mantido)
- **QR code**: em `/admin/qr`, tela cheia pronta para imprimir

## Regras

- Máximo **1 registro por funcionário por dia**
- Presença no dia = existe um registro naquele dia; não existe conceito de "falta"
- Semana de pagamento: **terça 00:00 até domingo 23:59** (segunda-feira não conta)
- Todas as datas/horas usam o fuso **America/Sao_Paulo**
- Backup automático do banco: uma cópia por dia em `data/backups/` (mantém os últimos 14)

## Rodando localmente

Requisitos: **Node.js 22.5+** (usa o SQLite embutido do Node — sem compilação nativa).

```bash
npm install
ADMIN_PASSWORD=minhasenha npm start
```

- Check-in: http://localhost:3000/checkin
- Admin: http://localhost:3000/admin (senha = `ADMIN_PASSWORD`; sem definir, usa `admin123` só para teste)
- QR code: http://localhost:3000/admin/qr

Na primeira execução o banco é criado em `data/presenca.db` com **3 funcionários de exemplo** (Vitor, Maria e João) para você testar.

### Variáveis de ambiente

| Variável | Obrigatória | Descrição |
|---|---|---|
| `ADMIN_PASSWORD` | **Sim (produção)** | Senha do painel admin |
| `PORT` | Não | Porta (padrão 3000) |
| `BASE_URL` | Não | URL pública fixa usada no QR code |
| `DB_PATH` | Não | Caminho do arquivo SQLite (padrão `data/presenca.db`) |
| `BACKUP_DIR` | Não | Pasta dos backups (padrão `data/backups`) |

## Deploy

### Railway / Render (mais fácil)

1. Suba este repositório no GitHub
2. Crie um novo serviço apontando para o repo (build: `npm install`, start: `npm start`)
3. Defina as variáveis `ADMIN_PASSWORD` e `BASE_URL` (a URL pública que o serviço te der)
4. **Importante**: adicione um **volume/disco persistente** e aponte `DB_PATH` para ele (ex.: monte o disco em `/dados` e defina `DB_PATH=/dados/presenca.db`). Sem isso, o banco zera a cada deploy
   - Render: "Disks" no painel do serviço
   - Railway: "Volumes" no painel do serviço

### VPS (Ubuntu/Debian)

```bash
# 1. Instale o Node 22+ (ex.: via https://github.com/nodesource/distributions)
# 2. Clone e instale
git clone <seu-repo> presenca && cd presenca
npm install

# 3. Rode como serviço com systemd
sudo tee /etc/systemd/system/presenca.service > /dev/null <<'EOF'
[Unit]
Description=Sistema de Presenca do Restaurante
After=network.target

[Service]
WorkingDirectory=/caminho/para/presenca
ExecStart=/usr/bin/node server.js
Environment=ADMIN_PASSWORD=troque-esta-senha
Environment=PORT=3000
Environment=BASE_URL=https://presenca.seudominio.com
Restart=always

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl enable --now presenca
```

Depois coloque um proxy reverso com HTTPS na frente (Caddy é o mais simples):

```bash
# /etc/caddy/Caddyfile
presenca.seudominio.com {
    reverse_proxy localhost:3000
}
```

## Estrutura do banco (SQLite)

- **funcionarios**: `id`, `nome`, `ativo` (0/1), `diaria` (opcional), `criado_em`
- **registros**: `id`, `funcionario_id`, `timestamp` (UTC ISO), `data_local` (data de SP, garante 1 registro/dia via UNIQUE), `origem` (`checkin` ou `manual`)

## Estrutura do projeto

```
server.js          # Servidor Express + rotas da API
lib/datas.js       # Datas/semana de pagamento (America/Sao_Paulo)
lib/db.js          # Banco SQLite + seed
lib/backup.js      # Backup diário automático
views/             # Páginas HTML (checkin, admin, login)
public/            # CSS e JS do frontend
```
