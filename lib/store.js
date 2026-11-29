// Storage for events and RSVPs.
// - With DATABASE_URL set (e.g. a free Neon Postgres database), data is saved there.
//   Use this on hosts like Render's free plan, where local files are wiped on restart.
// - Otherwise data is saved to a local JSON file.
// Either way the app keeps a copy in memory and writes the whole state on each change,
// which is plenty for one club.
const fs = require('fs');
const path = require('path');

// Shared behaviour: in-memory data plus writes that go one at a time, in order.
class BaseStore {
  constructor() {
    this.data = { events: [] };
    this.queue = Promise.resolve();
  }

  get events() {
    return this.data.events;
  }

  findEvent(id) {
    return this.data.events.find((g) => g.id === id);
  }

  save() {
    const next = this.queue.then(() => this.write());
    this.queue = next.catch(() => {});
    return next;
  }
}

class FileStore extends BaseStore {
  constructor(file) {
    super();
    this.file = file;
  }

  async load() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    if (fs.existsSync(this.file)) this.data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
  }

  async write() {
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
  }
}

class PostgresStore extends BaseStore {
  constructor(connectionString) {
    super();
    const { Pool } = require('pg');
    this.pool = new Pool({ connectionString, max: 3 });
  }

  async load() {
    await this.pool.query('CREATE TABLE IF NOT EXISTS app_state (id INT PRIMARY KEY, data JSONB NOT NULL)');
    const { rows } = await this.pool.query('SELECT data FROM app_state WHERE id = 1');
    if (rows.length) this.data = rows[0].data;
  }

  async write() {
    await this.pool.query(
      'INSERT INTO app_state (id, data) VALUES (1, $1) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data',
      [JSON.stringify(this.data)]
    );
  }

  close() {
    return this.pool.end();
  }
}

function createStore({ databaseUrl, file }) {
  return databaseUrl ? new PostgresStore(databaseUrl) : new FileStore(file);
}

module.exports = { createStore };
