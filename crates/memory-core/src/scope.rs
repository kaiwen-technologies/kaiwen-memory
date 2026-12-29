//! Which projects of a workspace an agent principal may work in (ADR-0066).
//!
//! The workspace owner gives a scope to a principal; nothing the agent sends is a source of it.
//! It is one of several conditions: a sharing label that would let a record leave the machine does
//! not open its project, and a project that is in scope does not widen a label.

use std::collections::BTreeSet;

/// In a scope list: the records that belong to no project. For reading only.
pub const GENERAL: &str = "general";
/// Alone in a scope list: the whole workspace, present and future projects, reading and writing.
pub const EVERYTHING: &str = "*";
/// The most entries one scope may name.
pub const MAX_SCOPE_ENTRIES: usize = 200;
/// Prefix of the ledger subject that holds a principal's scope.
pub const SCOPE_SUBJECT: &str = "projects:";

/// The default is nothing at all.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ProjectAccess {
    /// A person, or an agent the owner explicitly gave the whole workspace.
    All,
    Only {
        projects: BTreeSet<String>,
        /// Records without a project may be READ.
        general: bool,
    },
}

impl Default for ProjectAccess {
    fn default() -> Self {
        Self::none()
    }
}

impl ProjectAccess {
    pub fn none() -> Self {
        Self::Only {
            projects: BTreeSet::new(),
            general: false,
        }
    }

    pub fn is_all(&self) -> bool {
        matches!(self, Self::All)
    }

    pub fn reads(&self, project: Option<&str>) -> bool {
        match self {
            Self::All => true,
            Self::Only { projects, general } => match project {
                Some(p) => projects.contains(p),
                None => *general,
            },
        }
    }

    /// Records without a project belong to the whole workspace: only a principal that has all of
    /// it changes them.
    pub fn writes(&self, project: Option<&str>) -> bool {
        self.is_all() || (project.is_some() && self.reads(project))
    }

    /// Sessions, events and checkpoints of the principal itself: its own activity outside any
    /// project stays its own; activity in a project needs that project, also after a revocation.
    pub fn own(&self, project: Option<&str>) -> bool {
        project.is_none() || self.reads(project)
    }

    /// As the owner writes it and as the ledger keeps it: sorted entries.
    pub fn entries(&self) -> Vec<String> {
        match self {
            Self::All => vec![EVERYTHING.into()],
            Self::Only { projects, general } => general
                .then(|| GENERAL.to_string())
                .into_iter()
                .chain(projects.iter().cloned())
                .collect(),
        }
    }

    pub fn to_ledger(&self) -> String {
        self.entries().join(",")
    }

    /// Anything that is not exactly a list this program writes gives less, never more.
    pub fn from_ledger(value: &str) -> Self {
        if value == EVERYTHING {
            return Self::All;
        }
        let entries: BTreeSet<&str> = value.split(',').filter(|e| !e.is_empty()).collect();
        Self::Only {
            general: entries.contains(GENERAL),
            projects: (entries.into_iter())
                .filter(|e| *e != GENERAL && crate::ids::is_valid_id(e))
                .map(str::to_string)
                .collect(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const A: &str = "prj_00000000000000000000000000000001";
    const B: &str = "prj_00000000000000000000000000000002";

    #[test]
    fn nothing_is_the_default_and_unreadable_values_give_nothing() {
        for a in [
            ProjectAccess::default(),
            ProjectAccess::from_ledger(""),
            ProjectAccess::from_ledger("*,"),
            ProjectAccess::from_ledger("**"),
            ProjectAccess::from_ledger(" general"),
            ProjectAccess::from_ledger("all"),
        ] {
            assert!(!a.reads(None) && !a.reads(Some(A)) && !a.writes(None) && !a.is_all());
            assert!(a.own(None) && !a.own(Some(A)));
        }
        // the star counts alone only
        assert!(!ProjectAccess::from_ledger(&format!("*,{A}")).reads(Some(B)));
    }

    #[test]
    fn general_records_are_read_but_not_written_within_a_scope() {
        let a = ProjectAccess::from_ledger(&format!("{GENERAL},{A}"));
        assert!(a.reads(None) && a.reads(Some(A)) && a.writes(Some(A)));
        assert!(!a.writes(None) && !a.reads(Some(B)) && !a.writes(Some(B)));
        assert!(ProjectAccess::All.writes(None) && ProjectAccess::All.writes(Some(B)));
    }

    #[test]
    fn the_ledger_form_is_stable() {
        for v in ["", "*", "general", A, &format!("general,{A},{B}")] {
            assert_eq!(ProjectAccess::from_ledger(v).to_ledger(), v);
        }
    }
}
