/* =====================================================================
   Persistência — tokens de link e orçamentos.
   - DATABASE_URL definido  → PostgreSQL (mesmo banco que o n8n usa)
   - sem DATABASE_URL        → arquivo JSON em ./data/db.json (MVP/local)
   ===================================================================== */
const fs = require('fs');
const path = require('path');

function fileStore(file) {
  const load = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return { tokens: [], orcamentos: [] }; } };
  let db = load();
  const save = () => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(db, null, 2)); };
  return {
    tipo: 'arquivo',
    async criarToken(t) { db.tokens.push({ ...t, usado: false, criado_em: new Date().toISOString() }); save(); },
    async buscarToken(token) {
      const t = db.tokens.find(x => x.token === token);
      if (!t || t.usado || new Date(t.expira_em) < new Date()) return null;
      return t;
    },
    async usarToken(token) { const t = db.tokens.find(x => x.token === token); if (t) { t.usado = true; save(); } },
    async salvarOrcamento(o) { db.orcamentos.push(o); save(); },
    async buscarOrcamento(protocolo) { return db.orcamentos.find(o => o.protocolo === protocolo) || null; },
    async listarOrcamentos(limite = 200) { return db.orcamentos.slice(-limite).reverse(); },
    async atualizarStatus(protocolo, status) { const o = db.orcamentos.find(x => x.protocolo === protocolo); if (o) { o.status = status; save(); } return !!o; },
  };
}

function pgStore(url) {
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: url });
  const row = r => r && { ...r, resultado: r.resultado_json, cliente: r.cliente_json };
  return {
    tipo: 'postgres',
    async criarToken(t) {
      await pool.query('INSERT INTO link_tokens (token, telefone, nome_lead, expira_em) VALUES ($1,$2,$3,$4)',
        [t.token, t.telefone, t.nome_lead, t.expira_em]);
    },
    async buscarToken(token) {
      const { rows } = await pool.query('SELECT * FROM link_tokens WHERE token=$1 AND usado=false AND expira_em > NOW() LIMIT 1', [token]);
      return rows[0] || null;
    },
    async usarToken(token) { await pool.query('UPDATE link_tokens SET usado=true WHERE token=$1', [token]); },
    async salvarOrcamento(o) {
      await pool.query(`INSERT INTO orcamentos (protocolo, token, telefone, nome_cliente, cliente_json, itens_json, resultado_json, total_a_vista, status, origem, criado_em)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [o.protocolo, o.token, o.cliente.telefone, o.cliente.nome, o.cliente, JSON.stringify(o.itens), o.resultado, o.resultado.total_a_vista, o.status, o.origem, o.criado_em]);
    },
    async buscarOrcamento(protocolo) {
      const { rows } = await pool.query('SELECT * FROM orcamentos WHERE protocolo=$1', [protocolo]);
      return row(rows[0]) || null;
    },
    async listarOrcamentos(limite = 200) {
      const { rows } = await pool.query('SELECT * FROM orcamentos ORDER BY criado_em DESC LIMIT $1', [limite]);
      return rows.map(row);
    },
    async atualizarStatus(protocolo, status) {
      const r = await pool.query('UPDATE orcamentos SET status=$2 WHERE protocolo=$1', [protocolo, status]);
      return r.rowCount > 0;
    },
  };
}

module.exports = function criarStore() {
  if (process.env.DATABASE_URL) return pgStore(process.env.DATABASE_URL);
  return fileStore(process.env.DB_FILE || path.join(__dirname, '..', 'data', 'db.json'));
};
