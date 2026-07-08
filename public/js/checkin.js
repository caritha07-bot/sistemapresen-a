// Página de check-in dos funcionários

const lista = document.getElementById('lista');
const confirmacao = document.getElementById('confirmacao');
const confIcone = document.getElementById('conf-icone');
const confTitulo = document.getElementById('conf-titulo');
const confDetalhe = document.getElementById('conf-detalhe');

document.getElementById('data-hoje').textContent =
  new Date().toLocaleDateString('pt-BR', {
    weekday: 'long', day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo',
  });

document.getElementById('conf-voltar').addEventListener('click', () => {
  confirmacao.classList.add('oculto');
  carregar();
});

async function carregar() {
  try {
    const resp = await fetch('/api/checkin/funcionarios');
    const dados = await resp.json();

    if (!dados.funcionarios.length) {
      lista.innerHTML = '<p class="carregando">Nenhum funcionário ativo cadastrado.</p>';
      return;
    }

    lista.innerHTML = '';
    for (const f of dados.funcionarios) {
      const botao = document.createElement('button');
      botao.className = 'botao-funcionario' + (f.registrado_hoje ? ' registrado' : '');
      botao.innerHTML = f.registrado_hoje
        ? `<span class="nome">${escapar(f.nome)}</span><span class="badge">✅ ${f.hora}</span>`
        : `<span class="nome">${escapar(f.nome)}</span><span class="badge seta">›</span>`;
      botao.addEventListener('click', () => registrar(f));
      lista.appendChild(botao);
    }
  } catch {
    lista.innerHTML = '<p class="carregando">Erro ao carregar. Verifique a conexão e recarregue.</p>';
  }
}

async function registrar(funcionario) {
  try {
    const resp = await fetch('/api/checkin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ funcionario_id: funcionario.id }),
    });
    const dados = await resp.json();
    if (!resp.ok) {
      mostrarConfirmacao('⚠️', 'Ops!', dados.erro || 'Não foi possível registrar.');
      return;
    }
    if (dados.ja_registrado) {
      mostrarConfirmacao('✅', 'Presença já registrada',
        `${dados.nome}, sua presença de hoje já foi registrada às ${dados.hora}.`);
    } else {
      mostrarConfirmacao('✅', 'Presença registrada!',
        `${dados.nome}, ${dados.hora}`);
    }
  } catch {
    mostrarConfirmacao('⚠️', 'Sem conexão', 'Não foi possível registrar. Tente novamente.');
  }
}

function mostrarConfirmacao(icone, titulo, detalhe) {
  confIcone.textContent = icone;
  confTitulo.textContent = titulo;
  confDetalhe.textContent = detalhe;
  confirmacao.classList.remove('oculto');
}

function escapar(texto) {
  const div = document.createElement('div');
  div.textContent = texto;
  return div.innerHTML;
}

carregar();
