//! ADR-0067: a restored vault opens nothing to an agent. Not what the backup allowed, not what the
//! vault in use allows, and not what both allow: the owner decides again, for every agent.
//!
//! Only existing facts are written. The ledger `sharing_policy` is append-only, so the earlier
//! decisions stay readable as history and stop counting. Records, checkpoints, sessions, events
//! and the access of people stay.

use crate::migrate::db_err;
use memory_core::StoreError;
use rusqlite::{Connection, params};

/// (workspace, principal, read, write, verify, admin)
type GrantRow = (String, String, i64, i64, i64, i64);

/// What the vault in use took away from anybody, read in one snapshot of it.
pub(crate) struct Revocations {
    disabled: Vec<(String, i64)>,
    grants: Vec<GrantRow>,
    branches: Vec<(String, String)>,
    branch_grants: std::collections::BTreeSet<(String, String, String)>,
}

pub(crate) fn revocations(live: &Connection) -> Result<Revocations, StoreError> {
    fn all<T>(
        c: &Connection,
        sql: &str,
        f: fn(&rusqlite::Row) -> rusqlite::Result<T>,
    ) -> Result<Vec<T>, StoreError> {
        c.prepare(sql)
            .map_err(db_err)?
            .query_map([], f)
            .map_err(db_err)?
            .collect::<Result<_, _>>()
            .map_err(db_err)
    }
    Ok(Revocations {
        disabled: all(
            live,
            "SELECT id, disabled_at_us FROM principals WHERE disabled_at_us IS NOT NULL",
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?,
        grants: all(
            live,
            "SELECT workspace_id, principal_id, can_read, can_write, can_verify, can_admin FROM grants",
            |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get(3)?,
                    r.get(4)?,
                    r.get(5)?,
                ))
            },
        )?,
        branches: all(live, "SELECT workspace_id, id FROM branches", |r| {
            Ok((r.get(0)?, r.get(1)?))
        })?,
        branch_grants: all(
            live,
            "SELECT workspace_id, branch_id, principal_id FROM branch_grants",
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )?
        .into_iter()
        .collect(),
    })
}

/// The administrator who goes on with the copy `c`: one whom nobody revoked, neither before the
/// backup nor in the vault in use since; the first one, `owner`, if there is a choice. Only if every
/// administrator of the copy was revoked it is one of those, because the data must stay reachable for
/// whoever owns the files (as with `reset_owner_token`).
pub(crate) fn administrator(c: &Connection, live: &Revocations) -> Result<String, StoreError> {
    let admins: Vec<(String, bool)> = c
        .prepare(
            "SELECT id, disabled_at_us IS NULL FROM principals WHERE is_admin = 1
             ORDER BY (name = 'owner') DESC, created_at_us, id",
        )
        .map_err(db_err)?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
        .map_err(db_err)?
        .collect::<Result<_, _>>()
        .map_err(db_err)?;
    let revoked = |id: &str| live.disabled.iter().any(|(x, _)| x == id);
    admins
        .iter()
        .find(|(id, enabled)| *enabled && !revoked(id))
        .or_else(|| admins.iter().find(|(_, enabled)| *enabled))
        .or_else(|| admins.first())
        .map(|(id, _)| id.clone())
        .ok_or_else(|| StoreError::Invalid("the backup contains no administrator principal".into()))
}

/// Close `c` to every agent, and take over what the vault in use took away from people. `owner` is
/// the [`administrator`] who goes on with it: it is never locked out. Runs in the transaction of the restore or
/// of the adoption, before the copy can be opened or used; a repeat adds nothing.
pub(crate) fn close(
    c: &Connection,
    owner: &str,
    live: &Revocations,
    now_us: i64,
) -> Result<(), StoreError> {
    let run = |sql: &str, p: &[&dyn rusqlite::ToSql]| c.execute(sql, p).map(drop).map_err(db_err);
    // 1. whoever was revoked stays revoked, except the one administrator who is left
    run(
        "UPDATE principals SET disabled_at_us = NULL WHERE id = ?1",
        &[&owner],
    )?;
    for (id, at) in &live.disabled {
        run(
            "UPDATE principals SET disabled_at_us = ?2 WHERE id = ?1 AND id <> ?3 AND disabled_at_us IS NULL",
            params![id, at, owner],
        )?;
    }
    // 2. agents have no grant; a person has no more than in the vault in use
    run(
        "UPDATE grants SET can_read = 0, can_write = 0, can_verify = 0, can_admin = 0
         WHERE principal_id IN (SELECT id FROM principals WHERE kind = 'agent')",
        &[],
    )?;
    for (ws, id, r, w, v, a) in &live.grants {
        run(
            "UPDATE grants SET can_read = MIN(can_read, ?3), can_write = MIN(can_write, ?4),
                 can_verify = MIN(can_verify, ?5), can_admin = MIN(can_admin, ?6)
             WHERE workspace_id = ?1 AND principal_id = ?2 AND principal_id <> ?7",
            params![ws, id, r, w, v, a, owner],
        )?;
    }
    run(
        "DELETE FROM branch_grants WHERE principal_id IN (SELECT id FROM principals WHERE kind = 'agent')",
        &[],
    )?;
    for (ws, branch) in &live.branches {
        let kept: Vec<String> = c
            .prepare_cached(
                "SELECT principal_id FROM branch_grants WHERE workspace_id = ?1 AND branch_id = ?2",
            )
            .map_err(db_err)?
            .query_map([ws, branch], |r| r.get(0))
            .map_err(db_err)?
            .collect::<Result<_, _>>()
            .map_err(db_err)?;
        for id in kept {
            if !(live.branch_grants).contains(&(ws.clone(), branch.clone(), id.clone())) {
                run(
                    "DELETE FROM branch_grants WHERE workspace_id = ?1 AND branch_id = ?2 AND principal_id = ?3",
                    params![ws, branch, id],
                )?;
            }
        }
    }
    // 3. the newest row of a subject counts: a closing row for each one that opens something, and
    //    for each text that so far exists on a branch only and has no row
    let workspaces: Vec<String> = c
        .prepare("SELECT id FROM workspaces")
        .map_err(db_err)?
        .query_map([], |r| r.get(0))
        .map_err(db_err)?
        .collect::<Result<_, _>>()
        .map_err(db_err)?;
    for ws in workspaces {
        let head = crate::inbox::policy_revision(c, &ws)? as i64;
        run(
            "WITH newest AS (
                 SELECT subject_kind, subject, value,
                        ROW_NUMBER() OVER (PARTITION BY subject_kind, subject ORDER BY rev DESC) AS n,
                        CASE WHEN subject_kind = 'label' THEN 'local_only'
                             WHEN subject_kind = 'binding' AND substr(subject, 1, length(?2)) = ?2 THEN ''
                             ELSE 'none' END AS closed
                 FROM sharing_policy WHERE workspace_id = ?1),
             closing AS (
                 SELECT subject_kind, subject, closed FROM newest WHERE n = 1 AND value <> closed
                 UNION ALL
                 SELECT DISTINCT 'label', memory_id, 'local_only' FROM branch_revisions r
                 WHERE workspace_id = ?1 AND label <> 'local_only' AND NOT EXISTS (
                     SELECT 1 FROM sharing_policy p INDEXED BY idx_policy_subject
                     WHERE p.workspace_id = ?1 AND p.subject_kind = 'label' AND p.subject = r.memory_id))
             INSERT INTO sharing_policy(workspace_id, rev, subject_kind, subject, value, changed_by, changed_at_us)
             SELECT ?1, ?3 + ROW_NUMBER() OVER (ORDER BY subject_kind, subject), subject_kind, subject, closed, ?4, ?5
             FROM closing",
            params![ws, memory_core::scope::SCOPE_SUBJECT, head, owner, now_us],
        )?;
    }
    // 4. nothing an agent left behind goes on by itself: the owner retries or discards its events
    run(
        "UPDATE events SET state = 'quarantined', updated_at_us = ?1,
             reason = 'restored from a backup: the owner decides whether it is processed'
         WHERE state IN ('accepted', 'processing')
           AND principal_id IN (SELECT id FROM principals WHERE kind = 'agent')",
        &[&now_us],
    )?;
    run(
        "UPDATE sessions SET state = 'interrupted', revision = revision + 1
         WHERE state = 'active' AND principal_id IN (SELECT id FROM principals WHERE kind = 'agent')",
        &[],
    )?;
    crate::operations::revoke_all(c, now_us)
}
