//! M5-H: the as-of graph read of the application service. Current authorization applies to a
//! historical query; only structure is returned (see [`crate::graph`]).

use super::*;
use crate::graph::{
    After, AsOfEdge, AsOfGraph, AsOfMark, EdgeScan, GraphQuery, GraphView, traverse,
};

struct StoreGraph<'a> {
    store: &'a dyn Store,
    ws: &'a str,
    seq: u64,
}

impl AsOfGraph for StoreGraph<'_> {
    fn rev_as_of(&self, id: &str) -> Result<Option<u64>, StoreError> {
        self.store.memory_rev_as_of(self.ws, id, self.seq)
    }
    fn archived_as_of(&self, id: &str) -> Result<bool, StoreError> {
        self.store.memory_archived_as_of(self.ws, id, self.seq)
    }
    fn marks_as_of(&self, id: &str) -> Result<Vec<AsOfMark>, StoreError> {
        self.store.memory_marks_as_of(self.ws, id, self.seq)
    }
    fn edges_as_of(
        &self,
        id: &str,
        scan: &EdgeScan,
        after: After,
        limit: usize,
    ) -> Result<Vec<AsOfEdge>, StoreError> {
        self.store
            .relations_as_of(self.ws, id, self.seq, scan, after, limit)
    }
}

impl<S: Store> MemoryService<S> {
    /// The relation graph around `seed` as it was at `as_of` (`head`, a sequence number, a commit
    /// id or a tag). An unknown, invisible or not-yet-existing seed is one and the same
    /// `NotFound`.
    pub fn graph_as_of(
        &self,
        p: &Principal,
        ws: &str,
        seed: &str,
        as_of: &str,
        query: &GraphQuery,
    ) -> Result<GraphView, E> {
        // The answer is computed under ONE sharing-policy revision (the visibility decision is
        // captured once). If the policy moved while the traversal ran, the answer may mix two
        // authorizations: it is discarded and recomputed, and after three tries the caller is
        // told to retry rather than given a mixed answer.
        for _ in 0..3 {
            let (view, used) = self.graph_as_of_once(p, ws, seed, as_of, query)?;
            if self.visibility(p, ws)?.revision() == used {
                return Ok(view);
            }
        }
        Err(E::Timeout)
    }

    fn graph_as_of_once(
        &self,
        p: &Principal,
        ws: &str,
        seed: &str,
        as_of: &str,
        query: &GraphQuery,
    ) -> Result<(GraphView, Option<u64>), E> {
        let vis = self.visibility(p, ws)?;
        let used = vis.revision();
        query.validate().map_err(|m| E::invalid("graph", &m))?;
        if !is_valid_id(seed) || !vis.sees(seed) {
            return Err(E::NotFound);
        }
        let (seq, disclosed) = self.resolve_history(ws, &vis, as_of)?;
        let g = StoreGraph {
            store: &*self.store as &dyn Store,
            ws,
            seq,
        };
        let Some(seed_rev) = g.rev_as_of(seed).map_err(map)? else {
            return Err(E::NotFound);
        };
        let mut view = traverse(&g, seq, seed, seed_rev, query, &|id| vis.sees(id)).map_err(map)?;
        view.as_of_seq = disclosed;
        Ok((view, used))
    }
}
