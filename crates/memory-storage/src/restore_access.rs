//! ADR-0067: a restored vault opens nothing to an agent. Not what the backup allowed, not what the
//! vault in use allows, and not what both allow: the owner decides again, for every agent.
//!
//! Only existing facts are written. The ledger `sharing_policy` is append-only, so the earlier
//! decisions stay readable as history and stop counting. Records, checkpoints, sessions, events
//! and the access of people stay.

use crate::migrate::db_err;
use memory_core::StoreError;
use memory_core::ids::{new_token, token_hash};
use rusqlite::{Connection, OptionalExtension, params};

/// (workspace, principal, read, write, verify, admin)
type GrantRow = (String, String, i64, i64, i64, i64);

struct Admin {
    id: String,
    name: String,
    created_at_us: i64,
}

/// What the vault in use took away from anybody, read in one snapshot of it.
pub(crate) struct Revocations {
    disabled: Vec<(String, i64)>,
    /// Everybody it knows, revoked or not.
    principals: Vec<String>,
    /// Its administrators who are not revoked, `owner` first.
    admins: Vec<Admin>,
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
        principals: all(live, "SELECT id FROM principals", |r| r.get(0))?,
        admins: all(
            live,
            "SELECT id, name, created_at_us FROM principals
             WHERE is_admin = 1 AND kind = 'user' AND disabled_at_us IS NULL
             ORDER BY (name = 'owner') DESC, created_at_us, id",
            |r| {
                Ok(Admin {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    created_at_us: r.get(2)?,
                })
            },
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

/// The administrator who goes on with a restored copy `c`: one who is an administrator of the vault
/// in use NOW. The backup gives nobody that right, so one whom it knows and who was revoked since
/// never comes back. One whom it does not know yet, or knows as revoked before the owner enabled
/// them again, is taken over from the vault in use. Without any the restore is refused.
///
/// Whom the vault in use never knew is revoked: it goes back to an older backup than this one, so it
/// cannot tell whether they were revoked meanwhile.
pub(crate) fn administrator(c: &Connection, live: &Revocations) -> Result<String, StoreError> {
    let known = serde_json::json!(live.principals).to_string();
    c.execute(
        "UPDATE principals SET disabled_at_us = ?2
         WHERE disabled_at_us IS NULL AND id NOT IN (SELECT value FROM json_each(?1))",
        params![known, memory_core::time::now_us()],
    )
    .map_err(db_err)?;
    let mut other = None;
    let mut taken = None;
    for a in &live.admins {
        match enabled_admin(c, &a.id)? {
            Some(true) => return Ok(a.id.clone()),
            Some(false) => other = other.or(Some((a, true))),
            None if name_taken(c, &a.name)? => taken = taken.or(Some(&a.name)),
            None => other = other.or(Some((a, false))),
        }
    }
    if let (None, Some(name)) = (other, taken) {
        return Err(StoreError::Invalid(format!(
            "somebody else in the backup is called {name:?}, like the administrator of the vault in use: nothing was changed. Make an administrator with another name in the vault in use and repeat the restore"
        )));
    }
    let Some((a, known)) = other else {
        return Err(StoreError::Invalid(
            "the vault in use has no administrator who is not revoked, so nobody can be given the restored vault: nothing was changed. The owner's offline recovery of the vault in use (`token reset-owner`) comes first".into(),
        ));
    };
    if known {
        c.execute(
            "UPDATE principals SET disabled_at_us = NULL WHERE id = ?1",
            [&a.id],
        )
        .map_err(db_err)?;
        return Ok(a.id.clone());
    }
    c.execute(
        "INSERT INTO principals(id, name, kind, is_admin, token_sha256, created_at_us) VALUES (?1, ?2, 'user', 1, ?3, ?4)",
        params![a.id, a.name, token_hash(&new_token()), a.created_at_us],
    )
    .map_err(db_err)?;
    for (ws, id, r, w, v, x) in live.grants.iter().filter(|g| g.1 == a.id) {
        c.execute(
            "INSERT INTO grants(workspace_id, principal_id, can_read, can_write, can_verify, can_admin)
             SELECT id, ?2, ?3, ?4, ?5, ?6 FROM workspaces WHERE id = ?1",
            params![ws, id, r, w, v, x],
        )
        .map_err(db_err)?;
    }
    Ok(a.id.clone())
}

/// The administrator who goes on when `c` becomes the vault in use: whoever holds the token that the
/// restore gave out (`holder`, read from its file). Revoked in the vault in use: refused, because no
/// other administrator has a token for this copy. If the file does not tell, any administrator of
/// the copy who was revoked may be the holder, so that is refused too.
pub(crate) fn adopting_administrator(
    c: &Connection,
    live: &Revocations,
    holder: Option<&str>,
) -> Result<String, StoreError> {
    let mut may_hold = true;
    if holder.is_none() {
        for (id, _) in &live.disabled {
            may_hold &= enabled_admin(c, id)? != Some(true);
        }
    }
    for a in live.admins.iter().filter(|_| may_hold) {
        if holder.is_none_or(|h| h == a.id) && enabled_admin(c, &a.id)? == Some(true) {
            return Ok(a.id.clone());
        }
    }
    Err(StoreError::Invalid(
        "the administrator of the restored copy is not an administrator of the vault in use any more, or its token file no longer says who that is and an administrator was revoked: nothing was changed. Repeat the restore into another directory; it goes to an administrator who is in use".into(),
    ))
}

/// Whether somebody in `c` has this name (without regard to case, as the column compares).
fn name_taken(c: &Connection, name: &str) -> Result<bool, StoreError> {
    c.query_row(
        "SELECT EXISTS(SELECT 1 FROM principals WHERE name = ?1)",
        [name],
        |r| r.get(0),
    )
    .map_err(db_err)
}

/// `None`: `c` does not know this administrator. Otherwise whether they are not revoked there.
fn enabled_admin(c: &Connection, id: &str) -> Result<Option<bool>, StoreError> {
    c.query_row(
        "SELECT disabled_at_us IS NULL FROM principals WHERE id = ?1 AND is_admin = 1",
        [id],
        |r| r.get(0),
    )
    .optional()
    .map_err(db_err)
}

/// Close `c` to every agent, and take over what the vault in use took away from people. `owner` is
/// the administrator who goes on with it, one of the vault in use: it is never locked out. Runs in the transaction of the restore or
/// of the adoption, before the copy can be opened or used; a repeat adds nothing.
pub(crate) fn close(
    c: &Connection,
    owner: &str,
    live: &Revocations,
    now_us: i64,
) -> Result<(), StoreError> {
    let run = |sql: &str, p: &[&dyn rusqlite::ToSql]| c.execute(sql, p).map(drop).map_err(db_err);
    // 1. whoever was revoked stays revoked, and an administrator is one of the vault in use
    for (id, at) in &live.disabled {
        run(
            "UPDATE principals SET disabled_at_us = ?2 WHERE id = ?1 AND disabled_at_us IS NULL",
            params![id, at],
        )?;
    }
    let in_use: Vec<&str> = live.admins.iter().map(|a| a.id.as_str()).collect();
    let in_use = serde_json::json!(in_use).to_string();
    run(
        "UPDATE principals SET disabled_at_us = ?2
         WHERE is_admin = 1 AND disabled_at_us IS NULL AND id NOT IN (SELECT value FROM json_each(?1))",
        params![in_use, now_us],
    )?;
    // 2. agents have no grant; a person has no more than in the vault in use
    run(
        "UPDATE grants SET can_read = 0, can_write = 0, can_verify = 0, can_admin = 0
         WHERE principal_id IN (SELECT id FROM principals WHERE kind = 'agent')",
        &[],
    )?;
    let known: std::collections::BTreeSet<(&str, &str)> = live
        .grants
        .iter()
        .map(|g| (g.0.as_str(), g.1.as_str()))
        .collect();
    let given: Vec<(String, String)> = c
        .prepare("SELECT workspace_id, principal_id FROM grants WHERE principal_id <> ?1")
        .map_err(db_err)?
        .query_map([owner], |r| Ok((r.get(0)?, r.get(1)?)))
        .map_err(db_err)?
        .collect::<Result<_, _>>()
        .map_err(db_err)?;
    for (ws, id) in &given {
        if !known.contains(&(ws, id)) {
            run(
                "UPDATE grants SET can_read = 0, can_write = 0, can_verify = 0, can_admin = 0
                 WHERE workspace_id = ?1 AND principal_id = ?2",
                params![ws, id],
            )?;
        }
    }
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
