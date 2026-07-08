const express = require('express');
const path = require('path');
const crypto = require('crypto');
const QRCode = require('qrcode');

const { db, seed } = require('./lib/db');
const { iniciarBackupAutomatico } = require('./lib/backup');
const datas = require('./lib/datas');

const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';
// URL pública fixa para o QR code (ex.: https://presenca.meurestaurante.com).
// Se vazio, usa o host da própria requisição.
const BASE_URL = process.env.BASE_URL || '';

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use('/static', express.static(path.join(__dirname, 'public')));

// ---------------------------------------------------------------------------
// Autenticação simples do admin (senha via variável de ambiente + cookie HMAC)
// ---------------------------------------------------------------------------

const SEGREDO_SESSAO = crypto.randomBytes(32); // sessões caem ao reiniciar o servidor
const TOKEN_ADMIN = crypto.createHmac('sha256', SEGREDO_SESSAO).update('admin').digest('hex');

function lerCookies(req) {
  const cookies = {};
  for (const par of (req.headers.cookie || '').split(';')) {
    const i = par.indexOf('=');
    if (i > 0) cookies[par.slice(0, i).trim()] = decodeURIComponent(par.slice(i + 1).trim());
  }
  return cookies;
}

function autenticado(req) {
  const token = lerCookies(req).admin_token || '';
  return token.length === TOKEN_ADMIN.length &&
    crypto.timingSafeEqual(Buffer.from(token), Buffer.from(TOKEN_ADMIN));
}

function exigirAdmin(req, res, next) {
  if (!autenticado(req)) return res.status(401).json({ erro: 'Não autenticado' });
  next();
}

app.post('/admin/login', (req, res) => {
  const senha = String(req.body.senha || '');
  const esperada = Buffer.from(ADMIN_PASSWORD);
  const recebida = Buffer.from(senha);
  const ok = esperada.length === recebida.length && crypto.timingSafeEqual(esperada, recebida);
  if (!ok) return res.redirect('/admin?erro=1');
  res.setHeader('Set-Cookie',
    `admin_token=${TOKEN_ADMIN}; HttpOnly; Path=/; Max-Age=${60 * 60 * 24 * 30}; SameSite=Lax`);
  res.redirect('/admin');
});

app.post('/admin/logout', (req, res) => {
  res.setHeader('Set-Cookie', 'admin_token=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax');
  res.redirect('/admin');
});

// ---------------------------------------------------------------------------
// Páginas
// ---------------------------------------------------------------------------

app.get('/', (req, res) => res.redirect('/checkin'));

app.get('/checkin', (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'checkin.html'));
});

app.get('/admin', (req, res) => {
  const pagina = autenticado(req) ? 'admin.html' : 'login.html';
  res.sendFile(path.join(__dirname, 'views', pagina));
});

app.get('/admin/qr', async (req, res) => {
  if (!autenticado(req)) return res.redirect('/admin');
  const base = BASE_URL || `${req.protocol}://${req.get('host')}`;
  const url = `${base.replace(/\/$/, '')}/checkin`;
  const dataUrl = await QRCode.toDataURL(url, { width: 900, margin: 2 });
  res.send(`<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>QR Code — Check-in</title>
  <style>
    body { margin: 0; min-height: 100vh; display: flex; flex-direction: column;
           align-items: center; justify-content: center; font-family: system-ui, sans-serif; }
    img { width: min(90vw, 90vh); height: auto; }
    h1 { margin: 0.5rem 0 0; font-size: 1.6rem; }
    p { color: #555; margin: 0.3rem 0 1rem; word-break: break-all; text-align: center; padding: 0 1rem; }
    .voltar { position: fixed; top: 1rem; left: 1rem; text-decoration: none; color: #2563eb; }
    @media print { .voltar { display: none; } }
  </style>
</head>
<body>
  <a class="voltar" href="/admin">← Voltar</a>
  <img src="${dataUrl}" alt="QR code do check-in">
  <h1>Registre sua presença</h1>
  <p>${url}</p>
</body>
</html>`);
});

// ---------------------------------------------------------------------------
// API do check-in (pública — acessada pelo QR code fixo)
// ---------------------------------------------------------------------------

// Funcionários ativos + se já registraram presença hoje
app.get('/api/checkin/funcionarios', (req, res) => {
  const hoje = datas.dataLocal();
  const linhas = db.prepare(`
    SELECT f.id, f.nome, r.timestamp
      FROM funcionarios f
      LEFT JOIN registros r ON r.funcionario_id = f.id AND r.data_local = ?
     WHERE f.ativo = 1
     ORDER BY f.nome COLLATE NOCASE
  `).all(hoje);
  res.json({
    data: hoje,
    funcionarios: linhas.map((l) => ({
      id: l.id,
      nome: l.nome,
      registrado_hoje: !!l.timestamp,
      hora: l.timestamp ? datas.horaLocal(new Date(l.timestamp)) : null,
    })),
  });
});

// Registrar presença do dia (máximo 1 por dia — não duplica)
app.post('/api/checkin', (req, res) => {
  const funcionarioId = Number(req.body.funcionario_id);
  const funcionario = db.prepare('SELECT id, nome, ativo FROM funcionarios WHERE id = ?').get(funcionarioId);
  if (!funcionario || !funcionario.ativo) {
    return res.status(404).json({ erro: 'Funcionário não encontrado ou inativo' });
  }

  const agora = new Date();
  const hoje = datas.dataLocal(agora);

  const existente = db.prepare(
    'SELECT id, timestamp FROM registros WHERE funcionario_id = ? AND data_local = ?'
  ).get(funcionarioId, hoje);

  if (existente) {
    return res.json({
      ja_registrado: true,
      nome: funcionario.nome,
      hora: datas.horaLocal(new Date(existente.timestamp)),
    });
  }

  db.prepare(
    "INSERT INTO registros (funcionario_id, timestamp, data_local, origem) VALUES (?, ?, ?, 'checkin')"
  ).run(funcionarioId, agora.toISOString(), hoje);

  res.json({ ja_registrado: false, nome: funcionario.nome, hora: datas.horaLocal(agora) });
});

// ---------------------------------------------------------------------------
// API do admin (protegida)
// ---------------------------------------------------------------------------

app.use('/api/admin', exigirAdmin);

// Visão do dia: quem já registrou hoje e quem ainda não
app.get('/api/admin/hoje', (req, res) => {
  const hoje = datas.dataLocal();
  const linhas = db.prepare(`
    SELECT f.id, f.nome, f.ativo, r.timestamp, r.origem
      FROM funcionarios f
      LEFT JOIN registros r ON r.funcionario_id = f.id AND r.data_local = ?
     WHERE f.ativo = 1 OR r.id IS NOT NULL
     ORDER BY f.nome COLLATE NOCASE
  `).all(hoje);

  res.json({
    data: hoje,
    data_br: datas.formatarBR(hoje),
    dia_semana: datas.NOMES_DIAS[datas.diaSemana(hoje)],
    presentes: linhas.filter((l) => l.timestamp).map((l) => ({
      id: l.id, nome: l.nome, origem: l.origem,
      hora: datas.horaLocal(new Date(l.timestamp)),
    })),
    sem_registro: linhas.filter((l) => !l.timestamp).map((l) => ({ id: l.id, nome: l.nome })),
  });
});

// Monta os dados de uma semana de pagamento (terça a domingo)
function dadosDaSemana(terca) {
  const dias = datas.diasDaSemana(terca);

  const funcionarios = db.prepare(`
    SELECT DISTINCT f.id, f.nome, f.ativo, f.diaria
      FROM funcionarios f
      LEFT JOIN registros r ON r.funcionario_id = f.id AND r.data_local BETWEEN ? AND ?
     WHERE f.ativo = 1 OR r.id IS NOT NULL
     ORDER BY f.nome COLLATE NOCASE
  `).all(dias[0], dias[5]);

  const registros = db.prepare(
    'SELECT id, funcionario_id, timestamp, data_local, origem FROM registros WHERE data_local BETWEEN ? AND ?'
  ).all(dias[0], dias[5]);

  const porFuncionario = new Map();
  for (const r of registros) {
    if (!porFuncionario.has(r.funcionario_id)) porFuncionario.set(r.funcionario_id, {});
    porFuncionario.get(r.funcionario_id)[r.data_local] = {
      id: r.id,
      origem: r.origem,
      hora: datas.horaLocal(new Date(r.timestamp)),
    };
  }

  const linhas = funcionarios.map((f) => {
    const presencas = porFuncionario.get(f.id) || {};
    const totalDias = dias.filter((d) => presencas[d]).length;
    const totalPagar = f.diaria != null ? totalDias * f.diaria : null;
    return {
      id: f.id, nome: f.nome, ativo: !!f.ativo, diaria: f.diaria,
      presencas, total_dias: totalDias, total_pagar: totalPagar,
    };
  });

  return {
    terca,
    domingo: dias[5],
    periodo_br: `${datas.formatarBR(dias[0])} a ${datas.formatarBR(dias[5])}`,
    dias: dias.map((d) => ({
      data: d,
      data_br: datas.formatarCurtoBR(d),
      dia_semana: datas.NOMES_DIAS_CURTO[datas.diaSemana(d)],
    })),
    funcionarios: linhas,
    total_geral: linhas.reduce((soma, l) => soma + (l.total_pagar || 0), 0),
  };
}

// Visão da semana (com seletor: ?terca=YYYY-MM-DD; qualquer data é normalizada)
app.get('/api/admin/semana', (req, res) => {
  const ref = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.terca || ''))
    ? String(req.query.terca)
    : datas.dataLocal();
  res.json(dadosDaSemana(datas.tercaDaSemana(ref)));
});

// Fechamento: última semana completa (terça a domingo anteriores) — usado na quarta
app.get('/api/admin/fechamento', (req, res) => {
  const terca = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.terca || ''))
    ? datas.tercaDaSemana(String(req.query.terca))
    : datas.tercaDoFechamento();
  res.json(dadosDaSemana(terca));
});

// Exportar CSV do fechamento (separador ";" e vírgula decimal — abre direto no Excel BR)
app.get('/api/admin/fechamento.csv', (req, res) => {
  const terca = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.terca || ''))
    ? datas.tercaDaSemana(String(req.query.terca))
    : datas.tercaDoFechamento();
  const semana = dadosDaSemana(terca);

  const moeda = (v) => (v == null ? '' : v.toFixed(2).replace('.', ','));
  const cabecalho = [
    'Funcionario',
    ...semana.dias.map((d) => `${d.dia_semana} ${d.data_br}`),
    'Dias trabalhados', 'Diaria (R$)', 'Total (R$)',
  ];
  const linhas = semana.funcionarios.map((f) => [
    f.nome,
    ...semana.dias.map((d) => (f.presencas[d.data] ? 'X' : '')),
    f.total_dias, moeda(f.diaria), moeda(f.total_pagar),
  ]);
  linhas.push([]);
  linhas.push(['TOTAL GERAL', ...semana.dias.map(() => ''), '', '', moeda(semana.total_geral)]);

  const csv = '﻿' + [cabecalho, ...linhas]
    .map((linha) => linha.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';'))
    .join('\r\n');

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition',
    `attachment; filename="fechamento-${semana.terca}_a_${semana.domingo}.csv"`);
  res.send(csv);
});

// Gestão de funcionários
app.get('/api/admin/funcionarios', (req, res) => {
  const linhas = db.prepare(
    'SELECT id, nome, ativo, diaria, criado_em FROM funcionarios ORDER BY ativo DESC, nome COLLATE NOCASE'
  ).all();
  res.json(linhas.map((l) => ({ ...l, ativo: !!l.ativo })));
});

app.post('/api/admin/funcionarios', (req, res) => {
  const nome = String(req.body.nome || '').trim();
  if (!nome) return res.status(400).json({ erro: 'Nome é obrigatório' });
  const diaria = req.body.diaria === '' || req.body.diaria == null ? null : Number(req.body.diaria);
  if (diaria != null && (!Number.isFinite(diaria) || diaria < 0)) {
    return res.status(400).json({ erro: 'Diária inválida' });
  }
  const info = db.prepare('INSERT INTO funcionarios (nome, diaria) VALUES (?, ?)').run(nome, diaria);
  res.status(201).json({ id: Number(info.lastInsertRowid), nome, ativo: true, diaria });
});

app.patch('/api/admin/funcionarios/:id', (req, res) => {
  const funcionario = db.prepare('SELECT id FROM funcionarios WHERE id = ?').get(Number(req.params.id));
  if (!funcionario) return res.status(404).json({ erro: 'Funcionário não encontrado' });

  if (req.body.nome !== undefined) {
    const nome = String(req.body.nome).trim();
    if (!nome) return res.status(400).json({ erro: 'Nome não pode ser vazio' });
    db.prepare('UPDATE funcionarios SET nome = ? WHERE id = ?').run(nome, funcionario.id);
  }
  if (req.body.ativo !== undefined) {
    db.prepare('UPDATE funcionarios SET ativo = ? WHERE id = ?').run(req.body.ativo ? 1 : 0, funcionario.id);
  }
  if (req.body.diaria !== undefined) {
    const diaria = req.body.diaria === '' || req.body.diaria == null ? null : Number(req.body.diaria);
    if (diaria != null && (!Number.isFinite(diaria) || diaria < 0)) {
      return res.status(400).json({ erro: 'Diária inválida' });
    }
    db.prepare('UPDATE funcionarios SET diaria = ? WHERE id = ?').run(diaria, funcionario.id);
  }
  res.json({ ok: true });
});

// Correção manual: adicionar presença em qualquer dia (origem "manual")
app.post('/api/admin/registros', (req, res) => {
  const funcionarioId = Number(req.body.funcionario_id);
  const data = String(req.body.data || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return res.status(400).json({ erro: 'Data inválida' });
  const funcionario = db.prepare('SELECT id FROM funcionarios WHERE id = ?').get(funcionarioId);
  if (!funcionario) return res.status(404).json({ erro: 'Funcionário não encontrado' });

  const existente = db.prepare(
    'SELECT id FROM registros WHERE funcionario_id = ? AND data_local = ?'
  ).get(funcionarioId, data);
  if (existente) return res.status(409).json({ erro: 'Já existe registro nesse dia' });

  // São Paulo é UTC-3 fixo (sem horário de verão desde 2019)
  const timestamp = new Date(`${data}T12:00:00-03:00`).toISOString();
  const info = db.prepare(
    "INSERT INTO registros (funcionario_id, timestamp, data_local, origem) VALUES (?, ?, ?, 'manual')"
  ).run(funcionarioId, timestamp, data);
  res.status(201).json({ id: Number(info.lastInsertRowid) });
});

// Correção manual: remover um registro de presença
app.delete('/api/admin/registros/:id', (req, res) => {
  const info = db.prepare('DELETE FROM registros WHERE id = ?').run(Number(req.params.id));
  if (info.changes === 0) return res.status(404).json({ erro: 'Registro não encontrado' });
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------

seed();
iniciarBackupAutomatico();

app.listen(PORT, () => {
  console.log(`Sistema de presença rodando em http://localhost:${PORT}`);
  console.log(`Check-in: /checkin  |  Admin: /admin  |  QR: /admin/qr`);
  if (!process.env.ADMIN_PASSWORD) {
    console.warn('AVISO: ADMIN_PASSWORD não definida — usando senha padrão "admin123". Defina em produção!');
  }
});
