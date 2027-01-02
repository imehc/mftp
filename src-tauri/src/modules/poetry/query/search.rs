//! Search reads: unigram FTS over title/author, and the trigram or LIKE
//! fallbacks used for body search when no body index is installed.

use rusqlite::{params, params_from_iter, Connection, OptionalExtension};

use crate::error::AppResult;
use crate::modules::poetry::model::{
    PoemSummary, PoetrySearchRequest, PoetrySearchResult, PoetrySearchScope,
};
use crate::modules::poetry::text;

use super::{collection_filter, like_escape, map_list_row, DynParam, PoetryDb, POEM_COLS};

impl PoetryDb {
    // ---- search ----

    pub fn search(&self, req: &PoetrySearchRequest) -> AppResult<PoetrySearchResult> {
        let normalized = text::normalize(&req.query);
        if normalized.is_empty() {
            return Ok(empty_search_result());
        }
        // Reuse a single connection across meta lookup and multi-scope queries.
        let conn = self.open()?;
        let body_indexed = conn
            .query_row(
                "SELECT value FROM meta WHERE key = ?1",
                params![crate::modules::poetry::db::META_BODY_INDEX_ENABLED],
                |row| row.get::<_, String>(0),
            )
            .optional()?
            .as_deref()
            == Some("1");

        match req.scope {
            PoetrySearchScope::Title | PoetrySearchScope::Author => {
                let column = if req.scope == PoetrySearchScope::Title {
                    "title"
                } else {
                    "author"
                };
                let limit = req.limit.clamp(1, 100) as usize;
                let mut items = search_fts_column_on(&conn, req, &normalized, column, req.offset)?;
                let has_more = items.len() > limit;
                items.truncate(limit);
                Ok(PoetrySearchResult {
                    items,
                    has_more,
                    body_indexed,
                })
            }
            PoetrySearchScope::Body => {
                search_body_on(&conn, req, &normalized, body_indexed, req.offset)
            }
            PoetrySearchScope::All => search_all_on(&conn, req, &normalized, body_indexed),
        }
    }
}

/// FTS search scoped to one normalized column (`title` or `author`) via
/// FTS5's `<column> : <phrase>` filter syntax.
fn search_fts_column_on(
    conn: &Connection,
    req: &PoetrySearchRequest,
    normalized: &str,
    column: &str,
    offset: u32,
) -> AppResult<Vec<PoemSummary>> {
    let tokens = text::char_tokens(normalized);
    let Some(phrase) = text::phrase_query(&tokens) else {
        return Ok(Vec::new());
    };
    let match_expr = format!("{column} : {phrase}");
    let limit = req.limit.clamp(1, 100) as i64;
    let (filter_sql, filter_values) = collection_filter(&req.collection_ids);
    let sql = format!(
        r#"
        SELECT {POEM_COLS}
        FROM poems_fts f
        JOIN poems p ON p.rowid = f.rowid
        JOIN collections c ON c.id = p.collection_id
        WHERE poems_fts MATCH ?{filter_sql}
        ORDER BY bm25(poems_fts), p.rowid
        LIMIT ? OFFSET ?
        "#
    );
    let mut stmt = conn.prepare(&sql)?;
    let mut bind: Vec<DynParam> = vec![Box::new(match_expr)];
    bind.extend(
        filter_values
            .iter()
            .map(|value| Box::new(value.clone()) as DynParam),
    );
    bind.push(Box::new(limit + 1));
    bind.push(Box::new(offset as i64));
    let rows = stmt
        .query_map(
            params_from_iter(bind.iter().map(DynParam::as_ref)),
            map_list_row,
        )?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows.into_iter().map(PoemSummary::from).collect())
}

/// Body-scope search: bigram FTS when enabled and the query has ≥2 chars,
/// otherwise LIKE with script-variant expansion.
fn search_body_on(
    conn: &Connection,
    req: &PoetrySearchRequest,
    normalized: &str,
    body_indexed: bool,
    offset: u32,
) -> AppResult<PoetrySearchResult> {
    let chars: Vec<char> = normalized
        .chars()
        .filter(|ch| ch.is_alphanumeric())
        .collect();
    if body_indexed && chars.len() >= 2 {
        let bigrams: Vec<String> = chars.windows(2).map(|pair| pair.iter().collect()).collect();
        if let Some(result) = search_body_fts_on(conn, req, &bigrams, offset)? {
            return Ok(result);
        }
        return search_body_like_on(conn, req, normalized, offset);
    }
    // Single-char (or unindexed) queries cannot form bigrams.
    search_body_like_on(conn, req, normalized, offset)
}

fn search_body_fts_on(
    conn: &Connection,
    req: &PoetrySearchRequest,
    bigrams: &[String],
    offset: u32,
) -> AppResult<Option<PoetrySearchResult>> {
    if bigrams.is_empty() {
        return Ok(None);
    }
    let match_expr = format!("\"{}\"", bigrams.join(" "));
    let limit = req.limit.clamp(1, 100) as i64;
    let (filter_sql, filter_values) = collection_filter(&req.collection_ids);
    let sql = format!(
        r#"
        SELECT {POEM_COLS}
        FROM poems_body_fts bf
        JOIN poems p ON p.rowid = bf.rowid
        JOIN collections c ON c.id = p.collection_id
        WHERE poems_body_fts MATCH ?{filter_sql}
        ORDER BY bm25(poems_body_fts), p.rowid
        LIMIT ? OFFSET ?
        "#
    );
    let mut stmt = conn.prepare(&sql)?;
    let mut bind: Vec<DynParam> = vec![Box::new(match_expr)];
    bind.extend(
        filter_values
            .iter()
            .map(|value| Box::new(value.clone()) as DynParam),
    );
    bind.push(Box::new(limit + 1));
    bind.push(Box::new(offset as i64));
    let rows = stmt
        .query_map(
            params_from_iter(bind.iter().map(DynParam::as_ref)),
            map_list_row,
        )?
        .collect::<Result<Vec<_>, _>>()?;
    let has_more = rows.len() > limit as usize;
    let items = rows
        .into_iter()
        .take(limit as usize)
        .map(PoemSummary::from)
        .collect();
    Ok(Some(PoetrySearchResult {
        has_more,
        items,
        body_indexed: true,
    }))
}

fn search_body_like_on(
    conn: &Connection,
    req: &PoetrySearchRequest,
    normalized: &str,
    offset: u32,
) -> AppResult<PoetrySearchResult> {
    let variants = text::expand_query_variants(normalized);
    if variants.is_empty() {
        return Ok(empty_search_result());
    }
    let limit = req.limit.clamp(1, 100) as i64;
    let clauses: Vec<String> = (0..variants.len())
        .map(|index| format!("p.body LIKE ?{} ESCAPE '\\'", index + 1))
        .collect();
    let (filter_sql, filter_values) = collection_filter(&req.collection_ids);
    let sql = format!(
        r#"
        SELECT {POEM_COLS}
        FROM poems p JOIN collections c ON c.id = p.collection_id
        WHERE ({}){filter_sql}
        ORDER BY p.rowid
        LIMIT ? OFFSET ?
        "#,
        clauses.join(" OR ")
    );
    let mut stmt = conn.prepare(&sql)?;
    let mut bind: Vec<DynParam> = variants
        .into_iter()
        .map(|variant| Box::new(format!("%{}%", like_escape(&variant))) as DynParam)
        .collect();
    bind.extend(
        filter_values
            .iter()
            .map(|value| Box::new(value.clone()) as DynParam),
    );
    bind.push(Box::new(limit + 1));
    bind.push(Box::new(offset as i64));
    let rows = stmt
        .query_map(
            params_from_iter(bind.iter().map(DynParam::as_ref)),
            map_list_row,
        )?
        .collect::<Result<Vec<_>, _>>()?;
    let has_more = rows.len() > limit as usize;
    let items = rows
        .into_iter()
        .take(limit as usize)
        .map(PoemSummary::from)
        .collect();
    Ok(PoetrySearchResult {
        has_more,
        items,
        body_indexed: false,
    })
}

/// Pick the best scope for each row before applying the global page boundary.
fn search_all_on(
    conn: &Connection,
    req: &PoetrySearchRequest,
    normalized: &str,
    body_indexed: bool,
) -> AppResult<PoetrySearchResult> {
    let mut matches = Vec::new();
    let mut bind: Vec<DynParam> = Vec::new();
    if let Some(phrase) = text::phrase_query(&text::char_tokens(normalized)) {
        for (scope, column) in ["title", "author"].into_iter().enumerate() {
            matches.push(format!(
                "SELECT rowid, {scope} AS scope, bm25(poems_fts) AS score
                 FROM poems_fts WHERE poems_fts MATCH ?"
            ));
            bind.push(Box::new(format!("{column} : {phrase}")));
        }
    }
    let chars: Vec<_> = normalized
        .chars()
        .filter(|ch| ch.is_alphanumeric())
        .collect();
    if body_indexed && chars.len() >= 2 {
        let bigrams: Vec<String> = chars.windows(2).map(|pair| pair.iter().collect()).collect();
        matches.push(
            "SELECT rowid, 2 AS scope, bm25(poems_body_fts) AS score
             FROM poems_body_fts WHERE poems_body_fts MATCH ?"
                .into(),
        );
        bind.push(Box::new(format!(r#""{}""#, bigrams.join(" "))));
    } else {
        let variants = text::expand_query_variants(normalized);
        if !variants.is_empty() {
            let clauses = vec!["body LIKE ? ESCAPE char(92)"; variants.len()].join(" OR ");
            matches.push(format!(
                "SELECT rowid, 2 AS scope, 0 AS score FROM poems WHERE {clauses}"
            ));
            bind.extend(
                variants
                    .into_iter()
                    .map(|variant| Box::new(format!("%{}%", like_escape(&variant))) as DynParam),
            );
        }
    }
    if matches.is_empty() {
        return Ok(empty_search_result());
    }
    let (filter_sql, filter_values) = collection_filter(&req.collection_ids);
    let sql = format!(
        r#"
        WITH hits AS MATERIALIZED ({}),
        ranked AS (
            SELECT rowid, scope, score,
                   row_number() OVER (PARTITION BY rowid ORDER BY scope, score) AS priority
            FROM hits
        )
        SELECT {POEM_COLS}
        FROM ranked r
        JOIN poems p ON p.rowid = r.rowid
        JOIN collections c ON c.id = p.collection_id
        WHERE r.priority = 1{filter_sql}
        ORDER BY r.scope, r.score, p.rowid
        LIMIT ? OFFSET ?
        "#,
        matches.join(" UNION ALL ")
    );
    let limit = req.limit.clamp(1, 100) as usize;
    bind.extend(
        filter_values
            .into_iter()
            .map(|value| Box::new(value) as DynParam),
    );
    bind.push(Box::new(limit as i64 + 1));
    bind.push(Box::new(i64::from(req.offset)));
    let mut stmt = conn.prepare(&sql)?;
    let mut items = stmt
        .query_map(
            params_from_iter(bind.iter().map(DynParam::as_ref)),
            map_list_row,
        )?
        .map(|row| row.map(PoemSummary::from))
        .collect::<Result<Vec<_>, _>>()?;
    let has_more = items.len() > limit;
    items.truncate(limit);
    Ok(PoetrySearchResult {
        items,
        has_more,
        body_indexed,
    })
}

fn empty_search_result() -> PoetrySearchResult {
    PoetrySearchResult {
        items: Vec::new(),
        has_more: false,
        body_indexed: false,
    }
}
