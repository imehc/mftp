use rusqlite::{params, params_from_iter, TransactionBehavior};

use super::{
    mcp::model::{
        CategoryCount, DetailsOutput, Field, ListInput, ListOutput, StatsInput, StatsOutput,
        TodoSort, TodoStatus, UpdateInput, VersionedItem,
    },
    model::{TodoItem, TodoItemInput, TodoPriority},
    note_assets::image_info,
    note_model::{TodoNoteDraft, TodoNoteImageInfo},
    note_repository::{details_in, draft_owner},
    repository::{
        check_expected_revision, normalize_input, row_to_item, valid_date, SELECT_COLUMNS,
    },
    TodoRepository,
};
use crate::{
    error::{AppError, AppResult, CustomErrorCode},
    storage::now_ms,
};

const MAX_DUE_AT: i64 = 253_402_300_799_999;
const MAX_CATEGORIES: usize = 100;

type DynParam = Box<dyn rusqlite::types::ToSql>;

struct Filters {
    status: &'static str,
    category: Option<String>,
    priority: Option<String>,
    query: Option<String>,
    due_date_from: Option<String>,
    due_date_to: Option<String>,
    due_at_from: Option<i64>,
    due_at_to: Option<i64>,
}

fn filter_status(status: TodoStatus) -> &'static str {
    match status {
        TodoStatus::Active => "active",
        TodoStatus::Completed => "completed",
        TodoStatus::Abandoned => "abandoned",
        TodoStatus::All => "all",
    }
}

#[allow(clippy::too_many_arguments)]
fn filters(
    status: &'static str,
    category: Option<String>,
    priority: Option<TodoPriority>,
    query: Option<String>,
    due_date_from: Option<String>,
    due_date_to: Option<String>,
    due_at_from: Option<i64>,
    due_at_to: Option<i64>,
) -> AppResult<Filters> {
    if query.as_ref().is_some_and(|value| value.len() > 1_024) {
        return Err(AppError::custom(CustomErrorCode::TodoNoteInvalid));
    }
    for date in [&due_date_from, &due_date_to].into_iter().flatten() {
        if !valid_date(date) {
            return Err(AppError::custom(CustomErrorCode::TodoDueDateInvalid));
        }
    }
    if matches!((&due_date_from, &due_date_to), (Some(from), Some(to)) if from > to) {
        return Err(AppError::custom(CustomErrorCode::TodoDueDateInvalid));
    }
    for timestamp in [due_at_from, due_at_to].into_iter().flatten() {
        if !(0..=MAX_DUE_AT).contains(&timestamp) {
            return Err(AppError::custom(CustomErrorCode::TodoDueTimeInvalid));
        }
    }
    if matches!((due_at_from, due_at_to), (Some(from), Some(to)) if from > to) {
        return Err(AppError::custom(CustomErrorCode::TodoDueTimeInvalid));
    }
    Ok(Filters {
        status,
        category,
        priority: priority.map(|value| value.as_str().to_owned()),
        query,
        due_date_from,
        due_date_to,
        due_at_from,
        due_at_to,
    })
}

const FILTER_SQL: &str = "WHERE (?1='all' OR (?1='active' AND completed=0 AND abandoned=0)
        OR (?1='completed' AND completed=1) OR (?1='abandoned' AND abandoned=1))
    AND (?2 IS NULL OR category=?2) AND (?3 IS NULL OR priority=?3)
    AND (?4 IS NULL OR instr(lower(title),lower(?4))>0
         OR instr(lower(coalesce(notes,'')),lower(?4))>0)
    AND (?5 IS NULL OR due_date >= ?5) AND (?6 IS NULL OR due_date <= ?6)
    AND (?7 IS NULL OR due_at >= ?7) AND (?8 IS NULL OR due_at <= ?8)";

impl Filters {
    fn params(self) -> Vec<DynParam> {
        vec![
            Box::new(self.status.to_owned()),
            Box::new(self.category),
            Box::new(self.priority),
            Box::new(self.query),
            Box::new(self.due_date_from),
            Box::new(self.due_date_to),
            Box::new(self.due_at_from),
            Box::new(self.due_at_to),
        ]
    }
}

impl TodoRepository {
    pub(crate) fn mcp_details(&self, id: &str) -> AppResult<DetailsOutput> {
        let mut connection = self.storage.conn()?;
        let transaction = connection.transaction()?;
        let details = details_in(&transaction, id)?;
        let mut images = details
            .document
            .unique_image_ids()
            .into_iter()
            .map(|asset| image_info(&transaction, asset, Some(id), None, false))
            .collect::<AppResult<Vec<_>>>()?;
        images.sort_by(|left, right| left.id.cmp(&right.id));
        transaction.commit()?;
        Ok(DetailsOutput { details, images })
    }

    pub(crate) fn mcp_list(&self, input: ListInput) -> AppResult<ListOutput> {
        let limit = input.limit.unwrap_or(30);
        if !(1..=100).contains(&limit) || input.offset > 1_000_000 {
            return Err(AppError::custom(CustomErrorCode::TodoNoteInvalid));
        }
        let filters = filters(
            filter_status(input.status.unwrap_or(TodoStatus::Active)),
            input.category,
            input.priority,
            input.query,
            input.due_date_from,
            input.due_date_to,
            input.due_at_from,
            input.due_at_to,
        )?;
        let order = match input.sort {
            TodoSort::CreatedDesc => "created_at DESC,id ASC",
            TodoSort::CreatedAsc => "created_at ASC,id ASC",
            TodoSort::UpdatedDesc => "updated_at DESC,id ASC",
            TodoSort::UpdatedAsc => "updated_at ASC,id ASC",
            TodoSort::DueAsc => {
                "due_date IS NULL ASC,due_date ASC,due_at IS NULL ASC,due_at ASC,created_at DESC,id ASC"
            }
            TodoSort::DueDesc => {
                "due_date IS NULL ASC,due_date DESC,due_at IS NULL ASC,due_at DESC,created_at DESC,id ASC"
            }
        };
        let connection = self.storage.conn()?;
        let columns = SELECT_COLUMNS.replace(", notes,", ", NULL AS notes,");
        let mut statement = connection.prepare(&format!(
            "SELECT {columns},revision FROM todo_items {FILTER_SQL} ORDER BY {order} LIMIT ?9 OFFSET ?10"
        ))?;
        let mut bind = filters.params();
        bind.push(Box::new(limit as i64 + 1));
        bind.push(Box::new(input.offset as i64));
        let mut items = statement
            .query_map(params_from_iter(bind.iter().map(DynParam::as_ref)), |row| {
                Ok(VersionedItem {
                    item: row_to_item(row)?,
                    revision: row.get(13)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        let next_offset = (items.len() > limit as usize).then_some(input.offset + limit);
        items.truncate(limit as usize);
        Ok(ListOutput { items, next_offset })
    }

    pub(crate) fn mcp_stats(&self, input: StatsInput) -> AppResult<StatsOutput> {
        let filters = filters(
            filter_status(input.status.unwrap_or(TodoStatus::All)),
            input.category,
            input.priority,
            input.query,
            input.due_date_from,
            input.due_date_to,
            input.due_at_from,
            input.due_at_to,
        )?;
        let connection = self.storage.conn()?;
        let params = filters.params();
        let (total, active, completed, abandoned) = connection.query_row(
            &format!(
                "SELECT COUNT(*),
                        COALESCE(SUM(CASE WHEN completed=0 AND abandoned=0 THEN 1 ELSE 0 END),0),
                        COALESCE(SUM(CASE WHEN completed=1 THEN 1 ELSE 0 END),0),
                        COALESCE(SUM(CASE WHEN abandoned=1 THEN 1 ELSE 0 END),0)
                 FROM todo_items {FILTER_SQL}"
            ),
            params_from_iter(params.iter().map(DynParam::as_ref)),
            |row| {
                Ok((
                    row.get::<_, u32>(0)?,
                    row.get::<_, u32>(1)?,
                    row.get::<_, u32>(2)?,
                    row.get::<_, u32>(3)?,
                ))
            },
        )?;
        let mut statement = connection.prepare(&format!(
            "SELECT category,COUNT(*) AS count FROM todo_items {FILTER_SQL}
             GROUP BY category ORDER BY count DESC,category IS NULL ASC,category ASC LIMIT ?9"
        ))?;
        let mut bind = params;
        bind.push(Box::new(MAX_CATEGORIES as i64 + 1));
        let mut categories = statement
            .query_map(params_from_iter(bind.iter().map(DynParam::as_ref)), |row| {
                Ok(CategoryCount {
                    category: row.get(0)?,
                    count: row.get(1)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        let categories_truncated = categories.len() > MAX_CATEGORIES;
        categories.truncate(MAX_CATEGORIES);
        Ok(StatsOutput {
            total,
            active,
            completed,
            abandoned,
            categories,
            categories_truncated,
        })
    }

    pub(crate) fn mcp_update(&self, input: UpdateInput) -> AppResult<TodoItem> {
        let mut connection = self.storage.conn()?;
        let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
        check_expected_revision(&transaction, &input.id, Some(input.revision))?;
        let current = details_in(&transaction, &input.id)?.item;
        let normalized = normalize_input(TodoItemInput {
            title: match input.title {
                Field::Missing => current.title,
                Field::Value(Some(title)) => title,
                Field::Value(None) => {
                    return Err(AppError::custom(CustomErrorCode::TodoTitleRequired))
                }
            },
            category: input.category.apply(current.category),
            notes: current.notes,
            due_date: input.due_date.apply(current.due_date),
            due_at: input.due_at.apply(current.due_at),
            completed: current.completed,
            priority: input.priority.apply(current.priority),
        })?;
        transaction.execute(
            "UPDATE todo_items SET title=?2,category=?3,due_date=?4,due_at=?5,priority=?6,
             updated_at=?7,revision=revision+1 WHERE id=?1",
            params![
                input.id,
                normalized.title,
                normalized.category,
                normalized.due_date,
                normalized.due_at,
                normalized.priority.map(|value| value.as_str()),
                now_ms()
            ],
        )?;
        let item = details_in(&transaction, &input.id)?.item;
        transaction.commit()?;
        self.notify_changed(&input.id);
        Ok(item)
    }

    pub(crate) fn mcp_set_state(
        &self,
        id: &str,
        revision: i64,
        value: bool,
        abandoned: bool,
    ) -> AppResult<TodoItem> {
        self.set_state(id, value, abandoned, Some(revision))
    }

    pub(crate) fn mcp_delete(&self, id: &str, revision: i64) -> AppResult<()> {
        self.delete_at_revision(id, Some(revision))
    }

    pub(crate) fn mcp_draft_images(&self, draft_id: &str) -> AppResult<Vec<TodoNoteImageInfo>> {
        let mut connection = self.storage.conn()?;
        let transaction = connection.transaction()?;
        let (item_id, _) = draft_owner(&transaction, draft_id)?;
        let mut statement = transaction.prepare(
            "SELECT id FROM todo_note_images WHERE draft_id=?1 OR item_id=?2 ORDER BY id",
        )?;
        let ids = statement
            .query_map(params![draft_id, item_id], |row| row.get::<_, String>(0))?
            .collect::<Result<Vec<_>, _>>()?;
        drop(statement);
        let images = ids
            .into_iter()
            .map(|id| image_info(&transaction, &id, item_id.as_deref(), Some(draft_id), false))
            .collect::<AppResult<Vec<_>>>()?;
        transaction.commit()?;
        Ok(images)
    }

    pub(crate) fn mcp_draft_snapshot(&self, draft: &TodoNoteDraft) -> AppResult<TodoNoteDraft> {
        self.ensure_note_draft(&draft.id)?;
        Ok(draft.clone())
    }

    pub(crate) fn mcp_discard_image(&self, draft_id: &str, asset_id: &str) -> AppResult<()> {
        let mut connection = self.storage.conn()?;
        let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
        draft_owner(&transaction, draft_id)?;
        let changed = transaction.execute(
            "DELETE FROM todo_note_images WHERE id=?1 AND draft_id=?2",
            params![asset_id, draft_id],
        )?;
        if changed != 1 {
            return Err(AppError::custom(CustomErrorCode::TodoNoteImageMissing));
        }
        transaction.commit()?;
        Ok(())
    }
}
