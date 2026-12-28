//! The single disclosure gate (ADR-0027). Every operation that returns or acts on stored records
//! asks it first.
//!
//! * A USER principal is local human administration: everything its grants allow.
//! * An AGENT principal sees only what the destination the workspace owner BOUND it to may
//!   receive. `local` sees everything, a provider sees what its label level permits, no binding or
//!   an unknown provider sees nothing (`SHARING_POLICY_UNKNOWN`).
//! * Whatever the label says, an AGENT sees only the projects the workspace owner gave it
//!   (ADR-0066). Without a scope it sees nothing.
//!
//! The decision uses authenticated identity and server-side policy only, never caller input.
//! Withheld records behave like records that do not exist.

use super::*;
use crate::context::Destination;
use crate::event::SharingPolicy;
use crate::review::ReadView;
use crate::scope::ProjectAccess;
use std::cell::RefCell;
use std::collections::HashMap;

/// Where a label comes from: the store, or the read view already held.
pub(crate) trait LabelSource {
    fn label_at(&self, ws: &str, memory_id: &str, revision: u64) -> Result<Privacy, StoreError>;
    /// `None`: no such record.
    fn project_at(&self, ws: &str, memory_id: &str) -> Result<Option<Option<String>>, StoreError>;
}

impl<S: Store> LabelSource for S {
    fn label_at(&self, ws: &str, memory_id: &str, revision: u64) -> Result<Privacy, StoreError> {
        self.sharing_label(ws, memory_id, revision)
    }
    fn project_at(&self, ws: &str, memory_id: &str) -> Result<Option<Option<String>>, StoreError> {
        self.memory_project(ws, memory_id)
    }
}

/// Labels inside a `read_view`: no second reader is taken while one is held.
pub(crate) struct ViewLabels<'a>(pub(crate) &'a dyn ReadView);

impl LabelSource for ViewLabels<'_> {
    fn label_at(&self, _ws: &str, memory_id: &str, revision: u64) -> Result<Privacy, StoreError> {
        self.0.sharing_label(memory_id, revision)
    }
    fn project_at(&self, _ws: &str, memory_id: &str) -> Result<Option<Option<String>>, StoreError> {
        self.0.memory_project(memory_id)
    }
}

/// The sharing policy at ONE revision, without the labels nobody asks about. Providers and
/// bindings are loaded; a label is read when first needed, as of that same revision. It holds
/// ledger facts, never authorization decisions, and lives no longer than one operation.
pub(crate) struct PolicyView<'a> {
    /// `labels` holds only those the store already read at `revision`.
    routes: SharingPolicy,
    ws: String,
    source: &'a dyn LabelSource,
    read: RefCell<HashMap<String, Privacy>>,
    access: ProjectAccess,
    /// A record's project never changes, so this is no state of the policy.
    projects: RefCell<HashMap<String, Option<Option<String>>>>,
}

impl<'a> PolicyView<'a> {
    /// `p`: the reader. Its project scope is taken from the same policy revision.
    pub(crate) fn new(
        p: &Principal,
        routes: SharingPolicy,
        ws: &str,
        source: &'a dyn LabelSource,
    ) -> Self {
        PolicyView {
            access: routes.access(p).unwrap_or_default(),
            routes,
            ws: ws.into(),
            source,
            read: RefCell::default(),
            projects: RefCell::default(),
        }
    }

    pub(crate) fn access(&self) -> &ProjectAccess {
        &self.access
    }

    fn project_allows(&self, memory_id: &str, ask: impl Fn(Option<&str>) -> bool) -> bool {
        if self.access.is_all() {
            return true;
        }
        if let Some(p) = self.projects.borrow().get(memory_id) {
            return p.as_ref().is_some_and(|p| ask(p.as_deref()));
        }
        // what cannot be established, or does not exist, is in no project scope
        let Ok(p) = self.source.project_at(&self.ws, memory_id) else {
            return false;
        };
        let ok = p.as_ref().is_some_and(|p| ask(p.as_deref()));
        self.projects.borrow_mut().insert(memory_id.into(), p);
        ok
    }

    /// The record belongs to what the reader was given.
    pub(crate) fn in_scope(&self, memory_id: &str) -> bool {
        self.project_allows(memory_id, |p| self.access.reads(p))
    }

    pub(crate) fn writable(&self, memory_id: &str) -> bool {
        self.project_allows(memory_id, |p| self.access.writes(p))
    }

    /// THE question of the gate: may this record reach `d` through this reader.
    pub(crate) fn permits(&self, d: &Destination, memory_id: &str) -> bool {
        self.in_scope(memory_id) && (*d == Destination::Local || d.permits(self.label(memory_id)))
    }

    /// Providers, bindings and revision: what a destination is decided from.
    pub(crate) fn routes(&self) -> &SharingPolicy {
        &self.routes
    }

    pub(crate) fn label(&self, memory_id: &str) -> Privacy {
        if let Some(l) = self.routes.labels.get(memory_id) {
            return *l;
        }
        if let Some(l) = self.read.borrow().get(memory_id) {
            return *l;
        }
        match self
            .source
            .label_at(&self.ws, memory_id, self.routes.revision)
        {
            Ok(l) => {
                self.read.borrow_mut().insert(memory_id.into(), l);
                l
            }
            // what cannot be established is not shared
            Err(_) => Privacy::LocalOnly,
        }
    }

    /// The same policy revision, read through `source` from here on.
    pub(crate) fn within<'b>(&self, source: &'b dyn LabelSource) -> PolicyView<'b> {
        PolicyView {
            routes: self.routes.clone(),
            ws: self.ws.clone(),
            source,
            read: RefCell::new(self.read.borrow().clone()),
            access: self.access.clone(),
            projects: RefCell::new(self.projects.borrow().clone()),
        }
    }
}

pub(crate) enum Visibility<'a> {
    All,
    Limited {
        destination: Destination,
        policy: Box<PolicyView<'a>>,
    },
}

impl<'a> Visibility<'a> {
    /// What a reader at `destination` sees under `policy`.
    pub(crate) fn at(destination: Destination, policy: PolicyView<'a>) -> Self {
        match destination {
            Destination::Local if policy.access.is_all() => Visibility::All,
            destination => Visibility::Limited {
                destination,
                policy: Box::new(policy),
            },
        }
    }
}

impl Visibility<'_> {
    /// The same decision with labels read through `source`.
    pub(crate) fn within<'b>(&self, source: &'b dyn LabelSource) -> Visibility<'b> {
        match self {
            Visibility::All => Visibility::All,
            Visibility::Limited {
                destination,
                policy,
            } => Visibility::Limited {
                destination: destination.clone(),
                policy: Box::new(policy.within(source)),
            },
        }
    }

    pub(crate) fn unrestricted(&self) -> bool {
        matches!(self, Visibility::All)
    }

    pub(crate) fn min_rank(&self) -> u8 {
        match self {
            Visibility::All => 0,
            Visibility::Limited { destination, .. } => destination.min_rank(),
        }
    }

    /// The projects the reader may be given anything of.
    pub(crate) fn access(&self) -> ProjectAccess {
        match self {
            Visibility::All => ProjectAccess::All,
            Visibility::Limited { policy, .. } => policy.access().clone(),
        }
    }

    /// Policy revision the decision was taken from; `None` if no policy is involved.
    pub(crate) fn revision(&self) -> Option<u64> {
        match self {
            Visibility::All => None,
            Visibility::Limited { policy, .. } => Some(policy.routes().revision),
        }
    }

    pub(crate) fn sees(&self, memory_id: &str) -> bool {
        match self {
            Visibility::All => true,
            Visibility::Limited {
                destination,
                policy,
            } => policy.permits(destination, memory_id),
        }
    }

    pub(crate) fn require(&self, memory_id: &str) -> Result<(), E> {
        if self.sees(memory_id) {
            Ok(())
        } else {
            Err(E::NotFound)
        }
    }

    /// [`Self::require`], and the caller may change the record. A record without a project belongs
    /// to the whole workspace: an agent limited to projects reads it at most.
    pub(crate) fn require_write(&self, memory_id: &str) -> Result<(), E> {
        self.require(memory_id)?;
        match self {
            Visibility::Limited { policy, .. } if !policy.writable(memory_id) => {
                Err(general_is_read_only())
            }
            _ => Ok(()),
        }
    }

    /// Remove every reference to a withheld record from a record the caller may see.
    pub(crate) fn record(&self, mut r: MemoryRecord) -> MemoryRecord {
        if !self.unrestricted() {
            r.marks
                .retain(|m| m.trigger_memory_id.as_deref().is_none_or(|t| self.sees(t)));
            for m in &mut r.marks {
                if !m.path.iter().all(|p| self.sees(p)) {
                    m.path.clear();
                    m.relation_id = None;
                }
            }
        }
        r
    }

    pub(crate) fn changes(&self, mut v: Vec<ValidityChange>) -> Vec<ValidityChange> {
        v.retain(|c| self.sees(&c.memory_id));
        for c in &mut v {
            if !c.path.iter().all(|p| self.sees(p)) {
                c.path.clear();
                c.mark_id = None;
            }
        }
        v
    }

    /// Structured refusals may name or count other records.
    pub(crate) fn error(&self, e: E) -> E {
        match e {
            E::Blocked { code, message, .. } if !self.unrestricted() => E::Blocked {
                code,
                message,
                items: Vec::new(),
            },
            other => other,
        }
    }

    pub(crate) fn written(&self, mut w: Written<MemoryRecord>) -> Result<Written<MemoryRecord>, E> {
        // an idempotent replay returns the CURRENT record, which may no longer be disclosable
        if w.replayed {
            self.require(&w.value.id)?;
        }
        w.value = self.record(w.value);
        w.validity = self.changes(w.validity);
        Ok(w)
    }
}

impl<S: Store> MemoryService<S> {
    /// Access check plus the disclosure decision. Call before touching any record.
    pub(crate) fn policy_view<'a>(&'a self, p: &Principal, ws: &str) -> Result<PolicyView<'a>, E> {
        let routes = self.store.sharing_routes(ws).map_err(map)?;
        Ok(PolicyView::new(p, routes, ws, &*self.store))
    }

    /// The projects `p` may work in NOW. An agent without a scope: none.
    pub(crate) fn scope(&self, p: &Principal, ws: &str) -> Result<ProjectAccess, E> {
        if p.kind == PrincipalKind::User {
            return Ok(ProjectAccess::All);
        }
        let routes = self.store.sharing_routes(ws).map_err(map)?;
        Ok(routes.access(p).unwrap_or_default())
    }

    /// The project a request names exists and is one the caller was given. Otherwise the same
    /// refusal: a project of others is like one that does not exist.
    pub(crate) fn project_in(
        &self,
        p: &Principal,
        ws: &str,
        field: &str,
        project: Option<&str>,
    ) -> Result<(), E> {
        if let Some(pid) = project
            && (!is_valid_id(pid)
                || self.store.project(ws, pid).map_err(map)?.is_none()
                || !self.scope(p, ws)?.reads(project))
        {
            return Err(E::invalid(field, "unknown project in this workspace"));
        }
        Ok(())
    }

    pub(crate) fn visibility<'a>(&'a self, p: &Principal, ws: &str) -> Result<Visibility<'a>, E> {
        self.access(p, ws, Need::Read)?;
        if p.kind == PrincipalKind::User {
            return Ok(Visibility::All);
        }
        let policy = self.policy_view(p, ws)?;
        let destination = m3::destination(p, policy.routes(), None)?;
        Ok(Visibility::at(destination, policy))
    }

    /// A commit is disclosed only if EVERY record it touches or mentions is.
    pub(crate) fn commit_visible(&self, v: &Visibility, c: &CommitSummary) -> Result<bool, E> {
        if v.unrestricted() {
            return Ok(true);
        }
        let ws = c.commit.workspace_id.as_str();
        let mut ids: Vec<String> = c.changes.iter().map(|x| x.memory_id.clone()).collect();
        for ev in &c.events {
            ids.extend(ev.memory_id.clone());
            if ev.kind.starts_with("relation") {
                match self.store.get_relation(ws, &ev.ref_id).map_err(map)? {
                    Some(r) => ids.extend([r.src, r.dst]),
                    None => return Ok(false),
                }
            }
        }
        let mentioned = format!(
            "{} {}",
            c.commit.message,
            serde_json::json!(c.events.iter().map(|e| &e.detail).collect::<Vec<_>>())
        );
        ids.extend(mentioned_memory_ids(&mentioned));
        Ok(ids.iter().all(|id| v.sees(id)))
    }
}

pub(crate) fn general_is_read_only() -> E {
    E::Forbidden(
        "records without a project belong to the whole workspace: this agent may not create or change them"
            .into(),
    )
}

pub(crate) fn mentioned_memory_ids(text: &str) -> Vec<String> {
    text.match_indices("mem_")
        .filter_map(|(i, _)| text.get(i..i + 36))
        .filter(|s| s[4..].bytes().all(|b| b.is_ascii_hexdigit()))
        .map(str::to_string)
        .collect()
}
