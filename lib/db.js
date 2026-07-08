const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, 'presenca.db');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS funcionarios (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    nome      TEXT    NOT NULL,
    ativo     INTEGER NOT NULL DEFAULT 1,
    diaria    REAL,
    criado_em TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE TABLE IF NOT EXISTS registros (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    funcionario_id INTEGER NOT NULL REFERENCES funcionarios(id),
    timestamp      TEXT    NOT NULL,
    data_local     TEXT    NOT NULL,
    origem         TEXT    NOT NULL CHECK (origem IN ('checkin', 'manual')),
    UNIQUE (funcionario_id, data_local)
  );

  CREATE INDEX IF NOT EXISTS idx_registros_data ON registros (data_local);
`);

// Seed inicial: 3 funcionários de exemplo (só quando o banco está vazio)
function seed() {
  const { total } = db.prepare('SELECT COUNT(*) AS total FROM funcionarios').get();
  if (total > 0) return;
  const inserir = db.prepare('INSERT INTO funcionarios (nome, diaria) VALUES (?, ?)');
  inserir.run('Vitor', 120);
  inserir.run('Maria', 120);
  inserir.run('João', null);
  console.log('Seed: 3 funcionários de exemplo criados (Vitor, Maria, João).');
}

module.exports = { db, seed, DB_PATH, DATA_DIR };
