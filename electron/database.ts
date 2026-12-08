import Database from "better-sqlite3";
import { randomUUID } from "crypto";
import type { NoteInput } from "./types";
import { collectNoteLinks, decodeHtmlEntities, extractLinks, plainText } from "./link-utils";

function normalizeContactPeople(values: string[] = []) {
  const people = new Map<string, string>();
  for (const value of values.flatMap(item => item.split(","))) {
    const name = value.trim().replace(/\s+/g, " ");
    if (name && !people.has(name.toLocaleLowerCase("sv-SE"))) people.set(name.toLocaleLowerCase("sv-SE"), name);
  }
  return [...people.values()];
}

export class DittoDatabase {
  private db: Database.Database;

  constructor(path: string, readonly = false) {
    this.db = new Database(path, { readonly, timeout: 5000 });
    this.db.pragma("foreign_keys = ON");
    if (readonly) return;
    this.db.pragma("journal_mode = WAL");
    this.write(() => this.migrate());
  }

  write<T>(action: () => T): T { return this.db.transaction(action).immediate(); }
  dataVersion() { return this.db.pragma("data_version", { simple: true }); }
  close() { this.db.close(); }

  private migrate() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS notes (
        id TEXT PRIMARY KEY,
        parent_id TEXT REFERENCES notes(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        body_html TEXT NOT NULL DEFAULT '',
        body_plain_text TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'completed')),
        due_at TEXT,
        completed_at TEXT,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_notes_parent ON notes(parent_id);
      CREATE INDEX IF NOT EXISTS idx_notes_status ON notes(status, deleted_at);
      CREATE INDEX IF NOT EXISTS idx_notes_due ON notes(due_at);
      CREATE TRIGGER IF NOT EXISTS advance_note_revision AFTER UPDATE ON notes
      WHEN NEW.updated_at <= OLD.updated_at
      BEGIN
        UPDATE notes SET updated_at=strftime('%Y-%m-%dT%H:%M:%fZ', OLD.updated_at, '+0.001 seconds') WHERE id=NEW.id;
      END;

      CREATE TABLE IF NOT EXISTS sections (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL COLLATE NOCASE UNIQUE,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS note_sections (
        note_id TEXT PRIMARY KEY REFERENCES notes(id) ON DELETE CASCADE,
        section_id TEXT NOT NULL REFERENCES sections(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_note_sections_section ON note_sections(section_id);

      CREATE TABLE IF NOT EXISTS contexts (
        id TEXT PRIMARY KEY,
        note_id TEXT NOT NULL UNIQUE REFERENCES notes(id) ON DELETE CASCADE,
        type TEXT NOT NULL,
        person_name TEXT NOT NULL DEFAULT '',
        organization TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        external_url TEXT NOT NULL DEFAULT '',
        occurred_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS context_people (
        id TEXT PRIMARY KEY,
        context_id TEXT NOT NULL REFERENCES contexts(id) ON DELETE CASCADE,
        name TEXT NOT NULL COLLATE NOCASE,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        UNIQUE(context_id, name)
      );
      CREATE INDEX IF NOT EXISTS idx_context_people_context ON context_people(context_id, sort_order);
      CREATE INDEX IF NOT EXISTS idx_context_people_name ON context_people(name);

      CREATE TABLE IF NOT EXISTS links (
        id TEXT PRIMARY KEY,
        note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
        url TEXT NOT NULL,
        text TEXT,
        created_at TEXT NOT NULL,
        UNIQUE(note_id, url)
      );

      CREATE TABLE IF NOT EXISTS note_contacts (
        id TEXT PRIMARY KEY,
        note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
        name TEXT NOT NULL COLLATE NOCASE,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        UNIQUE(note_id, name)
      );
      CREATE INDEX IF NOT EXISTS idx_note_contacts_note ON note_contacts(note_id, sort_order);
      CREATE INDEX IF NOT EXISTS idx_note_contacts_name ON note_contacts(name);

      CREATE TABLE IF NOT EXISTS note_comments (
        id TEXT PRIMARY KEY,
        note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
        body_html TEXT NOT NULL,
        body_plain_text TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_note_comments_note ON note_comments(note_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS note_events (
        id TEXT PRIMARY KEY,
        note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
        event_type TEXT NOT NULL,
        changed_fields_json TEXT NOT NULL DEFAULT '{}',
        snapshot_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_events_note ON note_events(note_id, created_at DESC);
    `);
    const columns = this.db.prepare("PRAGMA table_info(notes)").all() as { name: string }[];
    if (!columns.some((column) => column.name === "is_flagged")) {
      this.db.exec("ALTER TABLE notes ADD COLUMN is_flagged INTEGER NOT NULL DEFAULT 0");
    }
    const contextColumns = this.db.prepare("PRAGMA table_info(contexts)").all() as { name: string }[];
    if (!contextColumns.some((column) => column.name === "occurred_at")) {
      this.db.exec("ALTER TABLE contexts ADD COLUMN occurred_at TEXT");
    }
    const linkColumns = this.db.prepare("PRAGMA table_info(links)").all() as { name: string }[];
    if (!linkColumns.some((column) => column.name === "text")) {
      this.db.exec("ALTER TABLE links ADD COLUMN text TEXT");
    }
    const notesWithLinks = this.db.prepare("SELECT id,title,body_html FROM notes WHERE EXISTS (SELECT 1 FROM links WHERE note_id=notes.id AND (text IS NULL OR TRIM(text)=''))")
      .all() as { id: string; title: string; body_html: string }[];
    const legacyLinks = this.db.prepare("SELECT id,url FROM links WHERE note_id=? AND (text IS NULL OR TRIM(text)='')");
    const backfillLinkText = this.db.prepare("UPDATE links SET text=? WHERE id=?");
    for (const note of notesWithLinks) {
      const extractedLinks = extractLinks(note.title, note.body_html);
      for (const storedLink of legacyLinks.all(note.id) as { id: string; url: string }[]) {
        const extracted = extractedLinks.find(link => link.url === decodeHtmlEntities(storedLink.url));
        if (extracted?.text) backfillLinkText.run(extracted.text, storedLink.id);
      }
    }
    const legacyPeople = this.db.prepare(`SELECT id, person_name, created_at FROM contexts
      WHERE TRIM(person_name) <> '' AND NOT EXISTS (SELECT 1 FROM context_people WHERE context_id=contexts.id)`).all() as { id: string; person_name: string; created_at: string }[];
    const insertLegacyPerson = this.db.prepare("INSERT INTO context_people (id,context_id,name,sort_order,created_at) VALUES (?,?,?,?,?)");
    for (const context of legacyPeople) insertLegacyPerson.run(randomUUID(), context.id, context.person_name.trim(), 0, context.created_at);
  }

  private hydrate(row: any) {
    const context = this.db.prepare("SELECT * FROM contexts WHERE note_id = ?").get(row.id) as any;
    const contextPeople = context
      ? this.db.prepare("SELECT name FROM context_people WHERE context_id = ? ORDER BY sort_order, rowid").all(context.id) as { name: string }[]
      : [];
    const contactPeople = this.db.prepare("SELECT name FROM note_contacts WHERE note_id = ? ORDER BY sort_order, rowid").all(row.id) as { name: string }[];
    const links = this.db.prepare("SELECT url,text FROM links WHERE note_id = ? ORDER BY created_at,rowid").all(row.id) as { url: string; text: string | null }[];
    const comments = this.db.prepare("SELECT body_html FROM note_comments WHERE note_id=? ORDER BY created_at DESC, rowid DESC")
      .all(row.id) as { body_html: string }[];
    return {
      id: row.id,
      parentId: row.parent_id,
      sectionId: this.effectiveSectionId(row.id),
      title: row.title,
      bodyHtml: row.body_html,
      status: row.status,
      flagged: Boolean(row.is_flagged),
      dueAt: row.due_at,
      completedAt: row.completed_at,
      deletedAt: row.deleted_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      context: context ? {
        type: context.type,
        people: contextPeople.map(person => person.name),
        organization: context.organization,
        email: context.email,
        description: context.description,
        occurredAt: context.occurred_at,
      } : null,
      contactPeople: contactPeople.map(person => person.name),
      links: collectNoteLinks(links, comments),
      commentCount: comments.length,
    };
  }

  private effectiveSectionId(noteId: string): string | null {
    const row = this.db.prepare(`WITH RECURSIVE ancestors(id,parent_id,depth) AS (
      SELECT id,parent_id,0 FROM notes WHERE id=?
      UNION ALL
      SELECT n.id,n.parent_id,a.depth+1 FROM notes n JOIN ancestors a ON a.parent_id=n.id
    )
    SELECT ns.section_id AS sectionId FROM ancestors a
    JOIN note_sections ns ON ns.note_id=a.id
    ORDER BY a.depth DESC LIMIT 1`).get(noteId) as { sectionId: string } | undefined;
    return row?.sectionId ?? null;
  }

  listSections() {
    return (this.db.prepare("SELECT id,name,sort_order FROM sections ORDER BY sort_order,name COLLATE NOCASE").all() as any[]).map(row => ({
      id: row.id,
      name: row.name,
      sortOrder: row.sort_order,
    }));
  }

  private validateSectionName(name: string, exceptId?: string) {
    const normalized = String(name ?? "").trim().replace(/\s+/g, " ");
    if (!normalized) throw new Error("Sektionsnamn krävs");
    const duplicate = this.db.prepare("SELECT id FROM sections WHERE name=? COLLATE NOCASE AND id<>?").get(normalized, exceptId ?? "") as { id: string } | undefined;
    if (duplicate) throw new Error("Det finns redan en sektion med det namnet");
    return normalized;
  }

  createSection(name: string) {
    const normalized = this.validateSectionName(name);
    const now = new Date().toISOString();
    const id = randomUUID();
    const next = (this.db.prepare("SELECT COALESCE(MAX(sort_order),-1)+1 AS value FROM sections").get() as { value: number }).value;
    this.db.prepare("INSERT INTO sections (id,name,sort_order,created_at,updated_at) VALUES (?,?,?,?,?)").run(id, normalized, next, now, now);
    return { id, name: normalized, sortOrder: next };
  }

  renameSection(id: string, name: string) {
    const normalized = this.validateSectionName(name, id);
    const now = new Date().toISOString();
    const result = this.db.prepare("UPDATE sections SET name=?,updated_at=? WHERE id=?").run(normalized, now, id);
    if (!result.changes) throw new Error("Sektionen hittades inte");
    const section = this.listSections().find(item => item.id === id);
    if (!section) throw new Error("Sektionen hittades inte");
    return section;
  }

  reorderSections(ids: string[]) {
    const existing = this.listSections().map(section => section.id);
    if (ids.length !== existing.length || new Set(ids).size !== ids.length || existing.some(id => !ids.includes(id))) {
      throw new Error("Ogiltig sektionsordning");
    }
    const now = new Date().toISOString();
    const update = this.db.prepare("UPDATE sections SET sort_order=?,updated_at=? WHERE id=?");
    this.db.transaction(() => ids.forEach((id, index) => update.run(index, now, id)))();
    return this.listSections();
  }

  deleteSection(id: string) {
    const count = (this.db.prepare(`SELECT COUNT(*) AS count FROM note_sections ns JOIN notes n ON n.id=ns.note_id
      WHERE ns.section_id=? AND n.deleted_at IS NULL`).get(id) as { count: number }).count;
    const result = this.db.prepare("DELETE FROM sections WHERE id=?").run(id);
    if (!result.changes) throw new Error("Sektionen hittades inte");
    return { count };
  }

  list(search = "", scope = "all", status = "all", exact = false) {
    const value = search.trim();
    if (!value) return (this.db.prepare(`SELECT * FROM notes WHERE deleted_at IS NULL
      ORDER BY status, CASE WHEN due_at IS NULL THEN 1 ELSE 0 END, due_at, created_at DESC`).all()).map((row) => this.hydrate(row));
    const statusSql = status === "open" || status === "completed" ? " AND n.status=?" : "";
    const statusParams = statusSql ? [status] : [];
    const personTerm = exact ? value : `%${value}%`;
    let rows: any[];
    if (scope === "contact-people") {
      const operator = exact ? "=" : "LIKE";
      rows = this.db.prepare(`SELECT DISTINCT n.* FROM notes n JOIN note_contacts nc ON nc.note_id=n.id
        WHERE n.deleted_at IS NULL${statusSql} AND nc.name ${operator} ? COLLATE NOCASE
        ORDER BY n.status, CASE WHEN n.due_at IS NULL THEN 1 ELSE 0 END, n.due_at, n.created_at DESC`).all(...statusParams, personTerm) as any[];
    } else if (scope === "context-people") {
      const operator = exact ? "=" : "LIKE";
      rows = this.db.prepare(`SELECT DISTINCT n.* FROM notes n JOIN contexts c ON c.note_id=n.id JOIN context_people cp ON cp.context_id=c.id
        WHERE n.deleted_at IS NULL${statusSql} AND cp.name ${operator} ? COLLATE NOCASE
        ORDER BY n.status, CASE WHEN n.due_at IS NULL THEN 1 ELSE 0 END, n.due_at, n.created_at DESC`).all(...statusParams, personTerm) as any[];
    } else {
      const term = `%${value}%`;
      rows = this.db.prepare(`SELECT DISTINCT n.* FROM notes n LEFT JOIN contexts c ON c.note_id=n.id LEFT JOIN context_people cp ON cp.context_id=c.id LEFT JOIN note_contacts nc ON nc.note_id=n.id LEFT JOIN note_comments cm ON cm.note_id=n.id
        WHERE n.deleted_at IS NULL${statusSql} AND (
          n.title LIKE ? OR n.body_plain_text LIKE ? OR c.type LIKE ? OR cp.name LIKE ?
          OR c.organization LIKE ? OR c.email LIKE ? OR c.description LIKE ? OR nc.name LIKE ?
          OR cm.body_plain_text LIKE ?
          OR CASE c.type
            WHEN 'teams-call' THEN 'Teams-samtal'
            WHEN 'phone-call' THEN 'Telefonsamtal'
            WHEN 'email' THEN 'E-post'
            WHEN 'teams-chat' THEN 'Teams-chatt'
            WHEN 'meeting' THEN 'Möte'
            WHEN 'other' THEN 'Annat'
          END LIKE ?
        )
        ORDER BY n.status, CASE WHEN n.due_at IS NULL THEN 1 ELSE 0 END, n.due_at, n.created_at DESC`)
        .all(...statusParams, term, term, term, term, term, term, term, term, term, term) as any[];
    }
    return rows.map((row) => this.hydrate(row));
  }

  listPeople(scope: string) {
    const source = scope === "context-people"
      ? `SELECT cp.name FROM context_people cp JOIN contexts c ON c.id=cp.context_id JOIN notes n ON n.id=c.note_id WHERE n.deleted_at IS NULL`
      : scope === "contact-people"
        ? `SELECT nc.name FROM note_contacts nc JOIN notes n ON n.id=nc.note_id WHERE n.deleted_at IS NULL`
        : `SELECT nc.name FROM note_contacts nc JOIN notes n ON n.id=nc.note_id WHERE n.deleted_at IS NULL
           UNION ALL
           SELECT cp.name FROM context_people cp JOIN contexts c ON c.id=cp.context_id JOIN notes n ON n.id=c.note_id WHERE n.deleted_at IS NULL`;
    const rows = this.db.prepare(`SELECT MIN(name) AS name FROM (${source})
      WHERE TRIM(name) <> '' GROUP BY name COLLATE NOCASE ORDER BY name COLLATE NOCASE`).all() as { name: string }[];
    return rows.map(row => row.name);
  }

  get(id: string) {
    const row = this.db.prepare("SELECT * FROM notes WHERE id = ? AND deleted_at IS NULL").get(id);
    return row ? this.hydrate(row) : null;
  }

  save(input: NoteInput) {
    if (!input.title.trim()) throw new Error("Titel krävs");
    const now = new Date().toISOString();
    const id = input.id ?? randomUUID();
    const existing = this.db.prepare("SELECT * FROM notes WHERE id = ? AND deleted_at IS NULL").get(id) as any;
    const previousSectionId = existing ? this.effectiveSectionId(id) : null;
    const previousContactPeople = existing
      ? (this.db.prepare("SELECT name FROM note_contacts WHERE note_id = ? ORDER BY sort_order, rowid").all(id) as { name: string }[]).map(person => person.name)
      : [];
    const contactPeople = normalizeContactPeople(input.contactPeople);
    const previousContextRow = existing ? this.db.prepare("SELECT * FROM contexts WHERE note_id = ?").get(id) as any : null;
    const previousContextPeople = previousContextRow
      ? (this.db.prepare("SELECT name FROM context_people WHERE context_id = ? ORDER BY sort_order, rowid").all(previousContextRow.id) as { name: string }[]).map(person => person.name)
      : [];
    const contextPeople = normalizeContactPeople(input.context?.people);
    const previousContext = previousContextRow ? {
      type: previousContextRow.type,
      people: previousContextPeople,
      organization: previousContextRow.organization,
      email: previousContextRow.email,
      description: previousContextRow.description,
      occurredAt: previousContextRow.occurred_at,
    } : null;
    const nextContext = input.context?.type ? {
      type: input.context.type,
      people: contextPeople,
      organization: input.context.organization ?? "",
      email: input.context.email ?? "",
      description: input.context.description ?? "",
      occurredAt: input.context.occurredAt || null,
    } : null;

    const transaction = this.db.transaction(() => {
      const parentId = input.parentId !== undefined ? input.parentId : existing?.parent_id ?? null;
      if (existing) {
        this.db.prepare(`UPDATE notes SET parent_id=?, title=?, body_html=?, body_plain_text=?, due_at=?, updated_at=? WHERE id=?`)
          .run(parentId, input.title.trim(), input.bodyHtml, plainText(input.bodyHtml), input.dueAt || null, now, id);
      } else {
        this.db.prepare(`INSERT INTO notes (id,parent_id,title,body_html,body_plain_text,due_at,created_at,updated_at)
          VALUES (?,?,?,?,?,?,?,?)`).run(id, parentId, input.title.trim(), input.bodyHtml, plainText(input.bodyHtml), input.dueAt || null, now, now);
      }

      if (!parentId) {
        this.db.prepare("DELETE FROM note_sections WHERE note_id=?").run(id);
        if (input.sectionId) {
          const section = this.db.prepare("SELECT id FROM sections WHERE id=?").get(input.sectionId);
          if (!section) throw new Error("Sektionen hittades inte");
          this.db.prepare("INSERT INTO note_sections (note_id,section_id) VALUES (?,?)").run(id, input.sectionId);
        }
      } else {
        this.db.prepare("DELETE FROM note_sections WHERE note_id=?").run(id);
      }

      this.db.prepare("DELETE FROM contexts WHERE note_id = ?").run(id);
      if (input.context?.type) {
        const contextId = randomUUID();
        this.db.prepare(`INSERT INTO contexts (id,note_id,type,person_name,organization,email,description,external_url,occurred_at,created_at,updated_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(contextId, id, input.context.type, contextPeople[0] ?? "", input.context.organization ?? "", input.context.email ?? "", input.context.description ?? "", "", input.context.occurredAt || null, now, now);
        contextPeople.forEach((name, index) => {
          this.db.prepare("INSERT INTO context_people (id,context_id,name,sort_order,created_at) VALUES (?,?,?,?,?)")
            .run(randomUUID(), contextId, name, index, now);
        });
      }

      this.db.prepare("DELETE FROM note_contacts WHERE note_id = ?").run(id);
      contactPeople.forEach((name, index) => {
        this.db.prepare("INSERT INTO note_contacts (id,note_id,name,sort_order,created_at) VALUES (?,?,?,?,?)")
          .run(randomUUID(), id, name, index, now);
      });

      this.db.prepare("DELETE FROM links WHERE note_id = ?").run(id);
      for (const link of extractLinks(input.title, input.bodyHtml)) {
        this.db.prepare("INSERT INTO links (id,note_id,url,text,created_at) VALUES (?,?,?,?,?)").run(randomUUID(), id, link.url, link.text, now);
      }

      const snapshot = this.hydrate(this.db.prepare("SELECT * FROM notes WHERE id = ?").get(id));
      const changed: Record<string, unknown> = {};
      if (existing) {
        if (existing.title !== input.title.trim()) changed.title = { from: existing.title, to: input.title.trim() };
        if (existing.body_html !== input.bodyHtml) changed.description = true;
        if (existing.due_at !== (input.dueAt || null)) changed.dueAt = { from: existing.due_at, to: input.dueAt || null };
        const nextSectionId = this.effectiveSectionId(id);
        if (previousSectionId !== nextSectionId) changed.sectionId = { from: previousSectionId, to: nextSectionId };
        if (JSON.stringify(previousContactPeople) !== JSON.stringify(contactPeople)) changed.contactPeople = { from: previousContactPeople, to: contactPeople };
        if (JSON.stringify(previousContext) !== JSON.stringify(nextContext)) changed.context = { from: previousContext, to: nextContext };
      }
      this.db.prepare(`INSERT INTO note_events (id,note_id,event_type,changed_fields_json,snapshot_json,created_at) VALUES (?,?,?,?,?,?)`)
        .run(randomUUID(), id, existing ? "updated" : "created", JSON.stringify(changed), JSON.stringify(snapshot), now);
    });
    transaction();
    return this.hydrate(this.db.prepare("SELECT * FROM notes WHERE id = ?").get(id));
  }

  toggle(id: string) {
    const row = this.db.prepare("SELECT * FROM notes WHERE id=? AND deleted_at IS NULL").get(id) as any;
    if (!row) throw new Error("Anteckningen hittades inte");
    const now = new Date().toISOString();
    const status = row.status === "open" ? "completed" : "open";
    const completedAt = status === "completed" ? now : null;
    const transaction = this.db.transaction(() => {
      this.db.prepare("UPDATE notes SET status=?, completed_at=?, updated_at=? WHERE id=?").run(status, completedAt, now, id);
      const snapshot = this.hydrate(this.db.prepare("SELECT * FROM notes WHERE id=?").get(id));
      this.db.prepare(`INSERT INTO note_events (id,note_id,event_type,changed_fields_json,snapshot_json,created_at) VALUES (?,?,?,?,?,?)`)
        .run(randomUUID(), id, status === "completed" ? "completed" : "reopened", JSON.stringify({ status: { from: row.status, to: status } }), JSON.stringify(snapshot), now);
    });
    transaction();
    return this.hydrate(this.db.prepare("SELECT * FROM notes WHERE id=?").get(id));
  }

  openDescendantCount(id: string) {
    return (this.db.prepare(`WITH RECURSIVE descendants(id,status) AS (
      SELECT id,status FROM notes WHERE parent_id=? AND deleted_at IS NULL
      UNION ALL
      SELECT n.id,n.status FROM notes n JOIN descendants d ON n.parent_id=d.id WHERE n.deleted_at IS NULL
    ) SELECT COUNT(*) AS count FROM descendants WHERE status='open'`).get(id) as { count: number }).count;
  }

  complete(id: string, includeDescendants = false) {
    const root = this.db.prepare("SELECT * FROM notes WHERE id=? AND deleted_at IS NULL").get(id) as any;
    if (!root) throw new Error("Anteckningen hittades inte");
    const targets = includeDescendants
      ? this.db.prepare(`WITH RECURSIVE targets(id,status) AS (
          SELECT id,status FROM notes WHERE id=? AND deleted_at IS NULL
          UNION ALL
          SELECT n.id,n.status FROM notes n JOIN targets t ON n.parent_id=t.id WHERE n.deleted_at IS NULL
        ) SELECT id FROM targets WHERE status='open'`).all(id) as { id: string }[]
      : root.status === "open" ? [{ id }] : [];
    const now = new Date().toISOString();
    const transaction = this.db.transaction(() => {
      for (const target of targets) {
        this.db.prepare("UPDATE notes SET status='completed', completed_at=?, updated_at=? WHERE id=?").run(now, now, target.id);
        const snapshot = this.hydrate(this.db.prepare("SELECT * FROM notes WHERE id=?").get(target.id));
        this.db.prepare(`INSERT INTO note_events (id,note_id,event_type,changed_fields_json,snapshot_json,created_at) VALUES (?,?,?,?,?,?)`)
          .run(randomUUID(), target.id, "completed", JSON.stringify({ status: { from: "open", to: "completed" } }), JSON.stringify(snapshot), now);
      }
    });
    transaction();
    return { count: targets.length, note: this.hydrate(this.db.prepare("SELECT * FROM notes WHERE id=?").get(id)) };
  }

  toggleFlag(id: string) {
    const row = this.db.prepare("SELECT * FROM notes WHERE id=? AND deleted_at IS NULL").get(id) as any;
    if (!row) throw new Error("Anteckningen hittades inte");
    const now = new Date().toISOString();
    const flagged = row.is_flagged ? 0 : 1;
    const transaction = this.db.transaction(() => {
      this.db.prepare("UPDATE notes SET is_flagged=?, updated_at=? WHERE id=?").run(flagged, now, id);
      const snapshot = this.hydrate(this.db.prepare("SELECT * FROM notes WHERE id=?").get(id));
      this.db.prepare(`INSERT INTO note_events (id,note_id,event_type,changed_fields_json,snapshot_json,created_at) VALUES (?,?,?,?,?,?)`)
        .run(randomUUID(), id, flagged ? "flagged" : "unflagged", JSON.stringify({ flagged: Boolean(flagged) }), JSON.stringify(snapshot), now);
    });
    transaction();
    return this.hydrate(this.db.prepare("SELECT * FROM notes WHERE id=?").get(id));
  }

  promote(id: string) {
    const row = this.db.prepare("SELECT * FROM notes WHERE id=? AND deleted_at IS NULL").get(id) as any;
    if (!row) throw new Error("Anteckningen hittades inte");
    if (!row.parent_id) return this.hydrate(row);
    const sectionId = this.effectiveSectionId(id);
    const now = new Date().toISOString();
    const transaction = this.db.transaction(() => {
      this.db.prepare("UPDATE notes SET parent_id=NULL, updated_at=? WHERE id=?").run(now, id);
      if (sectionId) this.db.prepare("INSERT OR REPLACE INTO note_sections (note_id,section_id) VALUES (?,?)").run(id, sectionId);
      const snapshot = this.hydrate(this.db.prepare("SELECT * FROM notes WHERE id=?").get(id));
      this.db.prepare(`INSERT INTO note_events (id,note_id,event_type,changed_fields_json,snapshot_json,created_at) VALUES (?,?,?,?,?,?)`)
        .run(randomUUID(), id, "promoted", JSON.stringify({ parentId: { from: row.parent_id, to: null } }), JSON.stringify(snapshot), now);
    });
    transaction();
    return this.hydrate(this.db.prepare("SELECT * FROM notes WHERE id=?").get(id));
  }

  completedCleanupCounts() {
    const now = Date.now();
    const cutoff30 = new Date(now - 30 * 86_400_000).toISOString();
    const cutoff10 = new Date(now - 10 * 86_400_000).toISOString();
    const count = (cutoff?: string) => {
      const row = cutoff
        ? this.db.prepare("SELECT COUNT(*) AS count FROM notes WHERE deleted_at IS NULL AND status='completed' AND completed_at < ?").get(cutoff) as { count: number }
        : this.db.prepare("SELECT COUNT(*) AS count FROM notes WHERE deleted_at IS NULL AND status='completed'").get() as { count: number };
      return row.count;
    };
    return { olderThan30: count(cutoff30), olderThan10: count(cutoff10), all: count() };
  }

  trashCompleted(olderThanDays: 30 | 10 | null) {
    const now = new Date();
    const cutoff = olderThanDays === null ? null : new Date(now.getTime() - olderThanDays * 86_400_000).toISOString();
    const selected = (cutoff
      ? this.db.prepare("SELECT id FROM notes WHERE deleted_at IS NULL AND status='completed' AND completed_at < ?").all(cutoff)
      : this.db.prepare("SELECT id FROM notes WHERE deleted_at IS NULL AND status='completed'").all()) as { id: string }[];
    if (!selected.length) return { count: 0 };
    const ids = selected.map((note) => note.id);
    const placeholders = ids.map(() => "?").join(",");
    const timestamp = now.toISOString();
    const detached = this.db.prepare(`SELECT id FROM notes WHERE deleted_at IS NULL AND parent_id IN (${placeholders}) AND id NOT IN (${placeholders})`).all(...ids, ...ids) as { id: string }[];
    const detachedSections = detached.map(note => ({ id: note.id, sectionId: this.effectiveSectionId(note.id) }));
    const transaction = this.db.transaction(() => {
      this.db.prepare(`UPDATE notes SET parent_id=NULL, updated_at=? WHERE deleted_at IS NULL AND parent_id IN (${placeholders}) AND id NOT IN (${placeholders})`)
        .run(timestamp, ...ids, ...ids);
      const assign = this.db.prepare("INSERT OR REPLACE INTO note_sections (note_id,section_id) VALUES (?,?)");
      detachedSections.forEach(note => { if (note.sectionId) assign.run(note.id, note.sectionId); });
      this.db.prepare(`UPDATE notes SET deleted_at=?, updated_at=? WHERE id IN (${placeholders})`).run(timestamp, timestamp, ...ids);
    });
    transaction();
    return { count: ids.length };
  }

  listTrash() {
    return (this.db.prepare(`SELECT * FROM notes WHERE deleted_at IS NOT NULL
      ORDER BY deleted_at DESC, updated_at DESC`).all() as any[]).map(row => this.hydrate(row));
  }

  purgeNote(id: string) {
    const deleted = this.db.prepare(`WITH RECURSIVE targets(id) AS (
      SELECT id FROM notes WHERE id=? AND deleted_at IS NOT NULL
      UNION ALL
      SELECT n.id FROM notes n JOIN targets t ON n.parent_id=t.id WHERE n.deleted_at IS NOT NULL
    ) SELECT id FROM targets`).all(id) as { id: string }[];
    if (!deleted.length) throw new Error("Anteckningen hittades inte i papperskorgen");
    const ids = deleted.map(note => note.id);
    const placeholders = ids.map(() => "?").join(",");
    const now = new Date().toISOString();
    const detached = this.db.prepare(`SELECT id FROM notes WHERE deleted_at IS NULL AND parent_id IN (${placeholders})`).all(...ids) as { id: string }[];
    const detachedSections = detached.map(note => ({ id: note.id, sectionId: this.effectiveSectionId(note.id) }));
    const transaction = this.db.transaction(() => {
      this.db.prepare(`UPDATE notes SET parent_id=NULL, updated_at=? WHERE deleted_at IS NULL AND parent_id IN (${placeholders})`)
        .run(now, ...ids);
      const assign = this.db.prepare("INSERT OR REPLACE INTO note_sections (note_id,section_id) VALUES (?,?)");
      detachedSections.forEach(note => { if (note.sectionId) assign.run(note.id, note.sectionId); });
      this.db.prepare(`DELETE FROM notes WHERE id IN (${placeholders})`).run(...ids);
    });
    transaction();
    return { count: ids.length };
  }

  purgeDeleted() {
    const deleted = this.db.prepare("SELECT id FROM notes WHERE deleted_at IS NOT NULL").all() as { id: string }[];
    if (!deleted.length) return { count: 0 };
    const ids = deleted.map((note) => note.id);
    const placeholders = ids.map(() => "?").join(",");
    const now = new Date().toISOString();
    const detached = this.db.prepare(`SELECT id FROM notes WHERE deleted_at IS NULL AND parent_id IN (${placeholders})`).all(...ids) as { id: string }[];
    const detachedSections = detached.map(note => ({ id: note.id, sectionId: this.effectiveSectionId(note.id) }));
    const transaction = this.db.transaction(() => {
      this.db.prepare(`UPDATE notes SET parent_id=NULL, updated_at=? WHERE deleted_at IS NULL AND parent_id IN (${placeholders})`)
        .run(now, ...ids);
      const assign = this.db.prepare("INSERT OR REPLACE INTO note_sections (note_id,section_id) VALUES (?,?)");
      detachedSections.forEach(note => { if (note.sectionId) assign.run(note.id, note.sectionId); });
      this.db.prepare(`DELETE FROM notes WHERE id IN (${placeholders})`).run(...ids);
    });
    transaction();
    return { count: ids.length };
  }

  trash(id: string) {
    const now = new Date().toISOString();
    const targets = this.db.prepare(`WITH RECURSIVE targets(id) AS (
      SELECT id FROM notes WHERE id=? AND deleted_at IS NULL
      UNION ALL
      SELECT n.id FROM notes n JOIN targets t ON n.parent_id=t.id WHERE n.deleted_at IS NULL
    ) SELECT id FROM targets`).all(id) as { id: string }[];
    if (!targets.length) throw new Error("Anteckningen hittades inte");
    const placeholders = targets.map(() => "?").join(",");
    this.db.prepare(`UPDATE notes SET deleted_at=?, updated_at=? WHERE id IN (${placeholders})`).run(now, now, ...targets.map(note => note.id));
    return { count: targets.length };
  }

  restore(id: string) {
    const targets = this.db.prepare(`WITH RECURSIVE targets(id) AS (
      SELECT id FROM notes WHERE id=? AND deleted_at IS NOT NULL
      UNION ALL
      SELECT n.id FROM notes n JOIN targets t ON n.parent_id=t.id WHERE n.deleted_at IS NOT NULL
    ) SELECT id FROM targets`).all(id) as { id: string }[];
    if (!targets.length) throw new Error("Anteckningen hittades inte i papperskorgen");
    const placeholders = targets.map(() => "?").join(",");
    const now = new Date().toISOString();
    this.db.prepare(`UPDATE notes SET deleted_at=NULL, updated_at=? WHERE id IN (${placeholders})`).run(now, ...targets.map(note => note.id));
    return { count: targets.length };
  }

  events(noteId: string) {
    return (this.db.prepare("SELECT * FROM note_events WHERE note_id=? ORDER BY created_at DESC, rowid DESC").all(noteId) as any[]).map((event) => ({
      id: event.id,
      type: event.event_type,
      changes: JSON.parse(event.changed_fields_json),
      snapshot: JSON.parse(event.snapshot_json),
      createdAt: event.created_at,
    }));
  }

  private validateCommentHtml(bodyHtml: string) {
    const html = String(bodyHtml ?? "").trim();
    const hasSafeImage = /<img\b[^>]*\bsrc=["'](?:data:image\/|https?:\/\/|blob:)/i.test(html);
    if (!plainText(html) && !hasSafeImage) throw new Error("Kommentaren får inte vara tom");
    return html;
  }

  listComments(noteId: string) {
    const note = this.db.prepare("SELECT id FROM notes WHERE id=? AND deleted_at IS NULL").get(noteId);
    if (!note) throw new Error("Anteckningen hittades inte");
    return (this.db.prepare("SELECT * FROM note_comments WHERE note_id=? ORDER BY created_at DESC,rowid DESC").all(noteId) as any[]).map(row => ({
      id: row.id,
      noteId: row.note_id,
      bodyHtml: row.body_html,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  addComment(noteId: string, bodyHtml: string) {
    const note = this.db.prepare("SELECT * FROM notes WHERE id=? AND deleted_at IS NULL").get(noteId) as any;
    if (!note) throw new Error("Anteckningen hittades inte");
    const html = this.validateCommentHtml(bodyHtml);
    const text = plainText(html);
    const now = new Date().toISOString();
    const id = randomUUID();
    this.db.transaction(() => {
      this.db.prepare("INSERT INTO note_comments (id,note_id,body_html,body_plain_text,created_at,updated_at) VALUES (?,?,?,?,?,?)").run(id, noteId, html, text, now, now);
      this.db.prepare("UPDATE notes SET updated_at=? WHERE id=?").run(now, noteId);
      const snapshot = this.hydrate(this.db.prepare("SELECT * FROM notes WHERE id=?").get(noteId));
      this.db.prepare("INSERT INTO note_events (id,note_id,event_type,changed_fields_json,snapshot_json,created_at) VALUES (?,?,?,?,?,?)")
        .run(randomUUID(), noteId, "comment_added", JSON.stringify({ commentId: id, commentText: text }), JSON.stringify(snapshot), now);
    })();
    return this.listComments(noteId).find(comment => comment.id === id)!;
  }

  updateComment(id: string, bodyHtml: string, expectedUpdatedAt?: string) {
    const row = this.db.prepare(`SELECT nc.*,n.deleted_at FROM note_comments nc JOIN notes n ON n.id=nc.note_id WHERE nc.id=?`).get(id) as any;
    if (!row || row.deleted_at) throw new Error("Kommentaren hittades inte");
    if (expectedUpdatedAt && expectedUpdatedAt !== row.updated_at) throw new Error("Kommentaren har ändrats. Läs in den sparade versionen.");
    const html = this.validateCommentHtml(bodyHtml);
    const text = plainText(html);
    const now = new Date(Math.max(Date.now(), Date.parse(row.updated_at) + 1)).toISOString();
    this.db.transaction(() => {
      this.db.prepare("UPDATE note_comments SET body_html=?,body_plain_text=?,updated_at=? WHERE id=?").run(html, text, now, id);
      this.db.prepare("UPDATE notes SET updated_at=? WHERE id=?").run(now, row.note_id);
      const snapshot = this.hydrate(this.db.prepare("SELECT * FROM notes WHERE id=?").get(row.note_id));
      this.db.prepare("INSERT INTO note_events (id,note_id,event_type,changed_fields_json,snapshot_json,created_at) VALUES (?,?,?,?,?,?)")
        .run(randomUUID(), row.note_id, "comment_updated", JSON.stringify({ commentId: id, from: row.body_plain_text, to: text }), JSON.stringify(snapshot), now);
    })();
    return this.listComments(row.note_id).find(comment => comment.id === id)!;
  }

  deleteComment(id: string) {
    const row = this.db.prepare(`SELECT nc.*,n.deleted_at FROM note_comments nc JOIN notes n ON n.id=nc.note_id WHERE nc.id=?`).get(id) as any;
    if (!row || row.deleted_at) throw new Error("Kommentaren hittades inte");
    const now = new Date().toISOString();
    this.db.transaction(() => {
      this.db.prepare("DELETE FROM note_comments WHERE id=?").run(id);
      this.db.prepare("UPDATE notes SET updated_at=? WHERE id=?").run(now, row.note_id);
      const snapshot = this.hydrate(this.db.prepare("SELECT * FROM notes WHERE id=?").get(row.note_id));
      this.db.prepare("INSERT INTO note_events (id,note_id,event_type,changed_fields_json,snapshot_json,created_at) VALUES (?,?,?,?,?,?)")
        .run(randomUUID(), row.note_id, "comment_deleted", JSON.stringify({ commentId: id, commentText: row.body_plain_text }), JSON.stringify(snapshot), now);
    })();
    return { noteId: row.note_id };
  }

  exportData() {
    const tables = ["sections", "note_sections", "notes", "contexts", "context_people", "note_contacts", "note_comments", "links", "note_events"];
    return {
      format: "ditto-backup",
      version: 4,
      exportedAt: new Date().toISOString(),
      data: Object.fromEntries(tables.map((table) => [table, this.db.prepare(`SELECT * FROM ${table}`).all()])),
    };
  }

  importData(payload: any, replace = false) {
    if (payload?.format !== "ditto-backup" || ![1, 2, 3, 4].includes(payload?.version) || !payload?.data?.notes) {
      throw new Error("Filen är inte en giltig Ditto-backup");
    }
    const transaction = this.db.transaction(() => {
      if (replace) {
        this.db.exec("DELETE FROM note_events; DELETE FROM links; DELETE FROM note_comments; DELETE FROM note_contacts; DELETE FROM context_people; DELETE FROM contexts; DELETE FROM note_sections; DELETE FROM notes; DELETE FROM sections;");
      }
      const sectionIdMap = new Map<string, string>();
      for (const row of payload.data.sections ?? []) {
        const byName = this.db.prepare("SELECT id FROM sections WHERE name=? COLLATE NOCASE").get(row.name) as { id: string } | undefined;
        if (byName && byName.id !== row.id) {
          sectionIdMap.set(row.id, byName.id);
        } else {
          this.db.prepare(`INSERT OR REPLACE INTO sections (id,name,sort_order,created_at,updated_at)
            VALUES (@id,@name,@sort_order,@created_at,@updated_at)`).run(row);
          sectionIdMap.set(row.id, row.id);
        }
      }
      for (const row of payload.data.notes) {
        this.db.prepare(`INSERT OR REPLACE INTO notes (id,parent_id,title,body_html,body_plain_text,status,is_flagged,due_at,completed_at,sort_order,created_at,updated_at,deleted_at)
          VALUES (@id,@parent_id,@title,@body_html,@body_plain_text,@status,@is_flagged,@due_at,@completed_at,@sort_order,@created_at,@updated_at,@deleted_at)`).run({ is_flagged: 0, ...row });
      }
      const imports: [string, string][] = [
        ["contexts", `INSERT OR REPLACE INTO contexts (id,note_id,type,person_name,organization,email,description,external_url,occurred_at,created_at,updated_at) VALUES (@id,@note_id,@type,@person_name,@organization,@email,@description,@external_url,@occurred_at,@created_at,@updated_at)`],
        ["context_people", `INSERT OR REPLACE INTO context_people (id,context_id,name,sort_order,created_at) VALUES (@id,@context_id,@name,@sort_order,@created_at)`],
        ["note_contacts", `INSERT OR REPLACE INTO note_contacts (id,note_id,name,sort_order,created_at) VALUES (@id,@note_id,@name,@sort_order,@created_at)`],
        ["note_comments", `INSERT OR REPLACE INTO note_comments (id,note_id,body_html,body_plain_text,created_at,updated_at) VALUES (@id,@note_id,@body_html,@body_plain_text,@created_at,@updated_at)`],
        ["links", `INSERT OR REPLACE INTO links (id,note_id,url,text,created_at) VALUES (@id,@note_id,@url,@text,@created_at)`],
        ["note_events", `INSERT OR REPLACE INTO note_events (id,note_id,event_type,changed_fields_json,snapshot_json,created_at) VALUES (@id,@note_id,@event_type,@changed_fields_json,@snapshot_json,@created_at)`],
      ];
      for (const [table, sql] of imports) {
        const statement = this.db.prepare(sql);
        for (const row of payload.data[table] ?? []) {
          if (table === "contexts") statement.run({ person_name: "", external_url: "", occurred_at: null, ...row });
          else if (table === "context_people" || table === "note_contacts") statement.run({ sort_order: 0, created_at: new Date().toISOString(), ...row });
          else if (table === "note_comments") statement.run({ body_plain_text: plainText(row.body_html ?? ""), updated_at: row.created_at ?? new Date().toISOString(), ...row });
          else if (table === "links") statement.run({ text: null, ...row });
          else statement.run(row);
        }
      }
      const insertNoteSection = this.db.prepare("INSERT OR REPLACE INTO note_sections (note_id,section_id) VALUES (?,?)");
      for (const row of payload.data.note_sections ?? []) {
        const sectionId = sectionIdMap.get(row.section_id) ?? row.section_id;
        if (this.db.prepare("SELECT id FROM sections WHERE id=?").get(sectionId)) insertNoteSection.run(row.note_id, sectionId);
      }
      if (!Array.isArray(payload.data.context_people)) {
        const insertPerson = this.db.prepare("INSERT OR IGNORE INTO context_people (id,context_id,name,sort_order,created_at) VALUES (?,?,?,?,?)");
        for (const context of payload.data.contexts ?? []) {
          const name = String(context.person_name ?? "").trim();
          if (name) insertPerson.run(randomUUID(), context.id, name, 0, context.created_at ?? new Date().toISOString());
        }
      }
    });
    transaction();
    return this.list();
  }
}
