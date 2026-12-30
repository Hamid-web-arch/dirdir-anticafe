// Bütün məlumatları bir PostgreSQL bazasından digərinə köçürür (Neon → Render Postgres).
// Bu kompüterdən bir dəfəlik işə salınır:
//
//   $env:SOURCE_DATABASE_URL = "postgresql://...neon.tech/..."    (köhnə baza — yalnız oxunur)
//   $env:TARGET_DATABASE_URL = "postgresql://...render.com/..."   (yeni baza — "External Database URL")
//   node scripts/copy-db.js
//
// Yeni bazada cədvəllər artıq olmalıdır (Render deploy zamanı `prisma migrate deploy` yaradır) və boş olmalıdır.
// Hər şey bir tranzaksiyadadır: bir yerdə xəta olsa, yeni bazada heç nə dəyişmir.
// Sonda hər cədvəlin sətir sayı iki bazada müqayisə olunur.
import pg from 'pg'

const BATCH_BYTES = 8 * 1024 * 1024 // bir INSERT-ə təxminən 8 MB (şəkil və videolar böyük sətirlərdir)

const sourceUrl = process.env.SOURCE_DATABASE_URL
const targetUrl = process.env.TARGET_DATABASE_URL
if (!sourceUrl || !targetUrl) {
  console.error('SOURCE_DATABASE_URL və TARGET_DATABASE_URL lazımdır (faylın əvvəlinə bax).')
  process.exit(1)
}
if (sourceUrl === targetUrl) {
  console.error('Mənbə və hədəf eyni bazadır.')
  process.exit(1)
}

const ssl = (url) => (/localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false })
const source = new pg.Client({ connectionString: sourceUrl, ssl: ssl(sourceUrl) })
const target = new pg.Client({ connectionString: targetUrl, ssl: ssl(targetUrl) })

const q = (name) => `"${name.replaceAll('"', '""')}"`

async function tables(client) {
  const { rows } = await client.query(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> '_prisma_migrations'
     ORDER BY table_name`,
  )
  return rows.map((r) => r.table_name)
}

async function migrations(client) {
  const { rows } = await client.query(
    `SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name`,
  )
  return rows.map((r) => r.migration_name)
}

async function count(client, table) {
  const { rows } = await client.query(`SELECT count(*)::int AS n FROM ${q(table)}`)
  return rows[0].n
}

await source.connect()
await target.connect()

try {
  // 1. Hər iki baza eyni sxemdədir?
  const [srcMig, dstMig] = [await migrations(source), await migrations(target)]
  if (srcMig.join() !== dstMig.join()) {
    throw new Error(
      `Miqrasiyalar fərqlidir.\n  mənbə: ${srcMig.at(-1)} (${srcMig.length})\n  hədəf: ${dstMig.at(-1)} (${dstMig.length})\n` +
        'Hər iki baza eyni kod versiyasında olmalıdır.',
    )
  }
  const list = await tables(source)
  const dstList = await tables(target)
  if (list.join() !== dstList.join()) throw new Error('Cədvəllərin siyahısı fərqlidir.')

  // 2. Yeni baza boşdur?
  for (const t of list) {
    if ((await count(target, t)) > 0) throw new Error(`Hədəf bazada "${t}" cədvəli boş deyil — köçürmə dayandırıldı.`)
  }

  // Mənbəni bir anlıq görüntüdən oxuyuruq — köçürmə vaxtı yazılan sifariş yarımçıq düşməsin
  await source.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
  await target.query('BEGIN')

  // 3. Xarici açarları (FK) müvəqqəti götürürük ki, cədvəllərin ardıcıllığı fərq etməsin; sonda yenidən yoxlanılır
  const { rows: fks } = await target.query(
    `SELECT conrelid::regclass::text AS tbl, conname, pg_get_constraintdef(oid) AS def
     FROM pg_constraint WHERE contype = 'f' AND connamespace = 'public'::regnamespace`,
  )
  for (const fk of fks) await target.query(`ALTER TABLE ${fk.tbl} DROP CONSTRAINT ${q(fk.conname)}`)

  const { rows: bin } = await source.query(
    `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema = 'public' AND data_type = 'bytea'`,
  )
  const binaryTables = new Set(bin.map((r) => r.table_name))

  // 4. Sətirləri köçürürük: JSON kimi oxuyub eyni tipli sətirlərə çeviririk (bytea, json, massivlər, tarixlər qorunur)
  for (const t of list) {
    const total = await count(source, t)
    let copied = 0
    let batch = []
    let batchBytes = 0
    const flush = async () => {
      if (batch.length === 0) return
      await target.query(`INSERT INTO ${q(t)} SELECT * FROM json_populate_recordset(NULL::${q(t)}, $1::json)`, [
        `[${batch.join(',')}]`,
      ])
      copied += batch.length
      batch = []
      batchBytes = 0
    }
    // Hissə-hissə oxuyuruq; şəkil/video cədvəllərində bir-bir, ki böyük fayllar birdən yaddaşa dolmasın
    const pageSize = binaryTables.has(t) ? 1 : 500
    for (let offset = 0; offset < total; offset += pageSize) {
      const { rows } = await source.query(
        `SELECT row_to_json(x)::text AS j FROM ${q(t)} x ORDER BY ctid LIMIT ${pageSize} OFFSET ${offset}`,
      )
      for (const { j } of rows) {
        if (batchBytes + j.length > BATCH_BYTES) await flush()
        batch.push(j)
        batchBytes += j.length
      }
    }
    await flush()
    console.log(`  ${t}: ${copied}/${total}`)
  }

  // 5. FK-ları qaytarırıq (PostgreSQL hamısını yoxlayır — uyğunsuzluq olsa, xəta verər və heç nə yazılmaz)
  for (const fk of fks) await target.query(`ALTER TABLE ${fk.tbl} ADD CONSTRAINT ${q(fk.conname)} ${fk.def}`)

  // 6. Avtomatik nömrələr (məs. User.customerNo): köhnə bazanın sayğacından davam edir —
  // silinmiş müştərinin nömrəsi (DD1006) yeni müştəriyə təkrar verilmir
  const { rows: seqs } = await target.query(
    `SELECT c.table_name, c.column_name, pg_get_serial_sequence(format('%I', c.table_name), c.column_name) AS seq
     FROM information_schema.columns c
     WHERE c.table_schema = 'public' AND c.column_default LIKE 'nextval(%'`,
  )
  for (const s of seqs) {
    const { rows: src } = await source.query(`SELECT last_value::bigint AS v, is_called FROM ${s.seq}`)
    const srcNext = BigInt(src[0].v) + (src[0].is_called ? 1n : 0n)
    const { rows: mx } = await target.query(
      `SELECT COALESCE(max(${q(s.column_name)}), 0)::bigint + 1 AS v FROM ${q(s.table_name)}`,
    )
    const next = srcNext > BigInt(mx[0].v) ? srcNext : BigInt(mx[0].v)
    await target.query(`SELECT setval($1, $2, false)`, [s.seq, next.toString()])
    console.log(`  ${s.table_name}.${s.column_name}: növbəti nömrə ${next}`)
  }

  // 7. Yoxlama: sətir sayları eynidir?
  for (const t of list) {
    const [a, b] = [await count(source, t), await count(target, t)]
    if (a !== b) throw new Error(`"${t}": mənbədə ${a}, hədəfdə ${b} sətir — köçürmə ləğv edildi.`)
  }

  await target.query('COMMIT')
  await source.query('COMMIT')
  console.log(`Hazırdır: ${list.length} cədvəl köçürüldü, sətir sayları eynidir.`)
} catch (err) {
  await target.query('ROLLBACK').catch(() => {})
  await source.query('ROLLBACK').catch(() => {})
  console.error('Köçürmə alınmadı, yeni bazada heç nə dəyişmədi:\n' + err.message)
  process.exitCode = 1
} finally {
  await source.end()
  await target.end()
}
