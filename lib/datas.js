// Utilitários de data/hora — TODAS as operações usam America/Sao_Paulo.
// Datas de calendário circulam como strings "YYYY-MM-DD" (data local de SP),
// o que evita qualquer ambiguidade de fuso ao comparar/agrupar dias.

const TZ = 'America/Sao_Paulo';

const fmtData = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
});
const fmtHora = new Intl.DateTimeFormat('pt-BR', {
  timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false,
});

// Data local de SP no formato YYYY-MM-DD
function dataLocal(d = new Date()) {
  return fmtData.format(d);
}

// Hora local de SP no formato HH:mm
function horaLocal(d = new Date()) {
  return fmtHora.format(d);
}

// Dia da semana (0=domingo ... 6=sábado) de uma data "YYYY-MM-DD"
function diaSemana(dataStr) {
  const [y, m, d] = dataStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function somarDias(dataStr, n) {
  const [y, m, d] = dataStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

// Terça-feira que abre a semana de pagamento da data informada.
// A semana vai de terça a domingo; a segunda-feira fica agrupada na
// semana anterior (já encerrada), pois não pertence a nenhuma semana de pagamento.
function tercaDaSemana(dataStr) {
  const offset = (diaSemana(dataStr) - 2 + 7) % 7; // ter=0, qua=1 ... dom=5, seg=6
  return somarDias(dataStr, -offset);
}

// Os 6 dias da semana de pagamento (terça a domingo) a partir da terça.
function diasDaSemana(terca) {
  return Array.from({ length: 6 }, (_, i) => somarDias(terca, i));
}

// Terça que abre a última semana COMPLETA (terça a domingo já encerrados).
// É a semana usada no fechamento de pagamento da quarta-feira.
function tercaDoFechamento(hoje = dataLocal()) {
  const offset = (diaSemana(hoje) - 2 + 7) % 7;
  const tercaAtual = somarDias(hoje, -offset);
  // Na segunda-feira (offset 6) a semana corrente já terminou no domingo.
  return offset === 6 ? tercaAtual : somarDias(tercaAtual, -7);
}

const NOMES_DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const NOMES_DIAS_CURTO = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function formatarBR(dataStr) {
  const [y, m, d] = dataStr.split('-');
  return `${d}/${m}/${y}`;
}

function formatarCurtoBR(dataStr) {
  const [, m, d] = dataStr.split('-');
  return `${d}/${m}`;
}

module.exports = {
  TZ,
  dataLocal,
  horaLocal,
  diaSemana,
  somarDias,
  tercaDaSemana,
  diasDaSemana,
  tercaDoFechamento,
  NOMES_DIAS,
  NOMES_DIAS_CURTO,
  formatarBR,
  formatarCurtoBR,
};
