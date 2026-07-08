// Backup automático do SQLite: uma cópia por dia (data de São Paulo),
// mantendo os últimos 14 arquivos. Roda no boot e a cada hora verifica
// se o backup do dia já existe.

const fs = require('fs');
const path = require('path');
const { DB_PATH } = require('./db');
const { dataLocal } = require('./datas');

const BACKUP_DIR = process.env.BACKUP_DIR || path.join(path.dirname(DB_PATH), 'backups');
const MANTER = 14;

function fazerBackupDiario() {
  try {
    if (!fs.existsSync(DB_PATH)) return;
    fs.mkdirSync(BACKUP_DIR, { recursive: true });

    const destino = path.join(BACKUP_DIR, `presenca-${dataLocal()}.db`);
    if (!fs.existsSync(destino)) {
      fs.copyFileSync(DB_PATH, destino);
      console.log(`Backup criado: ${destino}`);
    }

    // Remove backups além dos últimos MANTER (nomes ordenam por data)
    const antigos = fs.readdirSync(BACKUP_DIR)
      .filter((f) => /^presenca-\d{4}-\d{2}-\d{2}\.db$/.test(f))
      .sort()
      .slice(0, -MANTER);
    for (const f of antigos) fs.unlinkSync(path.join(BACKUP_DIR, f));
  } catch (err) {
    console.error('Falha no backup automático:', err.message);
  }
}

function iniciarBackupAutomatico() {
  fazerBackupDiario();
  setInterval(fazerBackupDiario, 60 * 60 * 1000).unref();
}

module.exports = { iniciarBackupAutomatico, BACKUP_DIR };
