// Painel admin — abas: Hoje, Semana, Fechamento, Funcionários

let tercaAtual = null;       // terça da semana exibida na aba Semana
let tercaFechamento = null;  // terça do fechamento exibido

// ---------------------------------------------------------------------------
// Navegação por abas
// ---------------------------------------------------------------------------

document.querySelectorAll('.aba').forEach((botao) => {
  botao.addEventListener('click', () => {
    document.querySelectorAll('.aba').forEach((b) => b.classList.remove('ativa'));
    document.querySelectorAll('.painel').forEach((p) => p.classList.add('oculto'));
    botao.classList.add('ativa');
    document.getElementById(`painel-${botao.dataset.aba}`).classList.remove('oculto');
    if (botao.dataset.aba === 'hoje') carregarHoje();
    if (botao.dataset.aba === 'semana') carregarSemana();
    if (botao.dataset.aba === 'funcionarios') carregarFuncionarios();
  });
});

async function api(url, opcoes) {
  const resp = await fetch(url, opcoes);
  if (resp.status === 401) { location.reload(); throw new Error('sessão expirada'); }
  const dados = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(dados.erro || 'Erro na requisição');
  return dados;
}

function escapar(texto) {
  const div = document.createElement('div');
  div.textContent = String(texto);
  return div.innerHTML;
}

const moeda = (v) => v == null ? '—' :
  v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

// ---------------------------------------------------------------------------
// Aba Hoje
// ---------------------------------------------------------------------------

async function carregarHoje() {
  const dados = await api('/api/admin/hoje');
  document.getElementById('hoje-titulo').textContent =
    `${dados.dia_semana}, ${dados.data_br}`;

  const presentes = document.getElementById('hoje-presentes');
  presentes.innerHTML = dados.presentes.length
    ? dados.presentes.map((p) =>
        `<li><strong>${escapar(p.nome)}</strong> — ${p.hora}` +
        (p.origem === 'manual' ? ' <span class="tag-manual">manual</span>' : '') + '</li>'
      ).join('')
    : '<li class="vazio">Ninguém registrou presença ainda.</li>';

  const ausentes = document.getElementById('hoje-ausentes');
  ausentes.innerHTML = dados.sem_registro.length
    ? dados.sem_registro.map((p) => `<li>${escapar(p.nome)}</li>`).join('')
    : '<li class="vazio">Todos os ativos registraram.</li>';
}

// ---------------------------------------------------------------------------
// Aba Semana (com correção manual ao tocar nas células)
// ---------------------------------------------------------------------------

document.getElementById('semana-anterior').addEventListener('click', () => mudarSemana(-7));
document.getElementById('semana-proxima').addEventListener('click', () => mudarSemana(7));

function mudarSemana(dias) {
  const [y, m, d] = tercaAtual.split('-').map(Number);
  tercaAtual = new Date(Date.UTC(y, m - 1, d + dias)).toISOString().slice(0, 10);
  carregarSemana();
}

async function carregarSemana() {
  const url = tercaAtual ? `/api/admin/semana?terca=${tercaAtual}` : '/api/admin/semana';
  const semana = await api(url);
  tercaAtual = semana.terca;
  document.getElementById('semana-periodo').textContent = semana.periodo_br;
  document.getElementById('tabela-semana').innerHTML = htmlTabelaSemana(semana, true);
  ligarCelulas(semana);
}

function htmlTabelaSemana(semana, editavel) {
  const cab = '<tr><th class="col-nome">Funcionário</th>' +
    semana.dias.map((d) => `<th>${d.dia_semana}<br><small>${d.data_br}</small></th>`).join('') +
    '<th>Dias</th>' +
    (editavel ? '' : '<th>Diária</th><th>Total</th>') +
    '</tr>';

  const linhas = semana.funcionarios.map((f) => {
    const celulas = semana.dias.map((d) => {
      const reg = f.presencas[d.data];
      const conteudo = reg ? (reg.origem === 'manual' ? '✅<small>m</small>' : '✅') : '';
      const atributos = editavel
        ? ` class="celula-presenca" data-funcionario="${f.id}" data-nome="${escapar(f.nome)}"` +
          ` data-data="${d.data}" data-databr="${d.dia_semana} ${d.data_br}"` +
          (reg ? ` data-registro="${reg.id}"` : '')
        : '';
      return `<td${atributos}>${conteudo}</td>`;
    }).join('');
    const extras = editavel ? '' :
      `<td>${moeda(f.diaria)}</td><td><strong>${f.total_pagar == null ? '—' : moeda(f.total_pagar)}</strong></td>`;
    const nome = escapar(f.nome) + (f.ativo ? '' : ' <span class="tag-inativo">inativo</span>');
    return `<tr><td class="col-nome">${nome}</td>${celulas}<td class="col-total">${f.total_dias}</td>${extras}</tr>`;
  }).join('');

  let rodape = '';
  if (!editavel && semana.total_geral > 0) {
    rodape = `<tr class="linha-total"><td class="col-nome">TOTAL GERAL</td>` +
      `<td colspan="${semana.dias.length + 2}"></td><td><strong>${moeda(semana.total_geral)}</strong></td></tr>`;
  }
  return cab + linhas + rodape;
}

function ligarCelulas(semana) {
  document.querySelectorAll('#tabela-semana .celula-presenca').forEach((celula) => {
    celula.addEventListener('click', async () => {
      const { funcionario, nome, data, databr, registro } = celula.dataset;
      try {
        if (registro) {
          if (!confirm(`Remover a presença de ${nome} em ${databr}?`)) return;
          await api(`/api/admin/registros/${registro}`, { method: 'DELETE' });
        } else {
          if (!confirm(`Adicionar presença manual para ${nome} em ${databr}?`)) return;
          await api('/api/admin/registros', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ funcionario_id: Number(funcionario), data }),
          });
        }
        carregarSemana();
      } catch (erro) {
        alert(erro.message);
      }
    });
  });
}

// ---------------------------------------------------------------------------
// Aba Fechamento
// ---------------------------------------------------------------------------

document.getElementById('gerar-fechamento').addEventListener('click', () => {
  tercaFechamento = null; // volta para a última semana completa
  carregarFechamento();
});

async function carregarFechamento() {
  const url = tercaFechamento
    ? `/api/admin/fechamento?terca=${tercaFechamento}`
    : '/api/admin/fechamento';
  const semana = await api(url);
  tercaFechamento = semana.terca;

  document.getElementById('fechamento-titulo').textContent =
    `Fechamento — ${semana.periodo_br}`;
  document.getElementById('tabela-fechamento').innerHTML = htmlTabelaSemana(semana, false);
  document.getElementById('baixar-csv').href =
    `/api/admin/fechamento.csv?terca=${semana.terca}`;
  document.getElementById('fechamento-resultado').classList.remove('oculto');
}

// ---------------------------------------------------------------------------
// Aba Funcionários
// ---------------------------------------------------------------------------

document.getElementById('form-novo').addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const nome = document.getElementById('novo-nome').value.trim();
  const diaria = document.getElementById('novo-diaria').value;
  try {
    await api('/api/admin/funcionarios', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nome, diaria }),
    });
    evento.target.reset();
    carregarFuncionarios();
  } catch (erro) {
    alert(erro.message);
  }
});

async function carregarFuncionarios() {
  const funcionarios = await api('/api/admin/funcionarios');
  const tabela = document.getElementById('tabela-funcionarios');
  tabela.innerHTML =
    '<tr><th class="col-nome">Nome</th><th>Diária</th><th>Status</th><th>Ações</th></tr>' +
    funcionarios.map((f) => `
      <tr class="${f.ativo ? '' : 'linha-inativa'}">
        <td class="col-nome">${escapar(f.nome)}</td>
        <td>${moeda(f.diaria)}</td>
        <td>${f.ativo ? 'Ativo' : '<span class="tag-inativo">Inativo</span>'}</td>
        <td class="col-acoes">
          <button class="botao-mini" data-acao="nome" data-id="${f.id}" data-nome="${escapar(f.nome)}">✏️ Nome</button>
          <button class="botao-mini" data-acao="diaria" data-id="${f.id}" data-diaria="${f.diaria ?? ''}">💰 Diária</button>
          <button class="botao-mini" data-acao="ativo" data-id="${f.id}" data-ativo="${f.ativo ? 1 : 0}">
            ${f.ativo ? '🚫 Desativar' : '↩️ Reativar'}
          </button>
        </td>
      </tr>`).join('');

  tabela.querySelectorAll('button[data-acao]').forEach((botao) => {
    botao.addEventListener('click', () => acaoFuncionario(botao.dataset));
  });
}

async function acaoFuncionario(d) {
  try {
    if (d.acao === 'nome') {
      const nome = prompt('Novo nome:', d.nome);
      if (nome === null || !nome.trim()) return;
      await api(`/api/admin/funcionarios/${d.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nome: nome.trim() }),
      });
    } else if (d.acao === 'diaria') {
      const valor = prompt('Valor da diária em R$ (deixe vazio para remover):', d.diaria);
      if (valor === null) return;
      await api(`/api/admin/funcionarios/${d.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ diaria: valor.trim() === '' ? null : Number(valor.replace(',', '.')) }),
      });
    } else if (d.acao === 'ativo') {
      const ativar = d.ativo === '0';
      if (!ativar && !confirm('Desativar este funcionário? O histórico é mantido.')) return;
      await api(`/api/admin/funcionarios/${d.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ativo: ativar }),
      });
    }
    carregarFuncionarios();
  } catch (erro) {
    alert(erro.message);
  }
}

// ---------------------------------------------------------------------------

carregarHoje();
