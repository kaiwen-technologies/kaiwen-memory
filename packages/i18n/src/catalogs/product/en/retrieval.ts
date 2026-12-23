/** Product prototype strings: retrieval. Owned by the retrieval feature. */
export const retrievalEn = {
  title: 'Retrieval',
  description: 'How memories are indexed and found.',
  notice: {
    title: 'Experimental and synthetic: no benchmark runs here',
    body: 'This is a bounded diagnostic sketch on synthetic data. Nothing on this page measures real retrieval quality or speed. Experimental thresholds are not claimed as met, and no real benchmark, embedding model or index is run.',
  },
  capabilities: {
    title: 'What exists, what is experimental, what is planned',
    caption: 'Retrieval capabilities and their status',
    name: 'Capability',
    status: 'Status',
    summary: 'What it does',
    demo: 'In this demo',
    lexical: {
      name: 'Lexical (exact-token full-text)',
      summary:
        'Ranks memories by exact-token matches with BM25 over the records you may see. This is the default and the only stable method.',
      demo: 'Runs on synthetic data with a simplified score.',
    },
    prefix: {
      name: 'Prefix expansion (experimental)',
      summary:
        'Widens context compilation with five-character prefix matching for Turkish and similar languages. Evidence comes from a small synthetic benchmark, not from real use.',
      demo: 'Not run here.',
    },
    hybrid: {
      name: 'Hybrid (lexical plus dense, fused)',
      summary:
        'Would merge lexical and vector candidates, for example with reciprocal rank fusion. Planned; no engine exists yet.',
      demo: 'Not available. Nothing here is hybrid.',
    },
    dense: {
      name: 'Dense (vector similarity)',
      summary:
        'Would find memories by embedding similarity. Candidates are still being evaluated; no performance winner is chosen and nothing is exposed by the API.',
      demo: 'Index spaces below are fictional.',
    },
    graph: {
      name: 'Graph expansion',
      summary:
        'Would follow relations to widen results, bounded in depth and size. Opt-in and not implemented.',
      demo: 'Not available.',
    },
    statuses: {
      stable: 'Implemented',
      experimental: 'Experimental',
      planned: 'Planned',
    },
  },
  spaces: {
    title: 'Index spaces (synthetic)',
    caption: 'Synthetic index spaces',
    description:
      'An index space pairs one embedding model with one vector dimension; spaces are never mixed. These two are invented for the demo.',
    model: 'Model',
    dimension: 'Dimension',
    state: 'State',
    progress: 'Progress',
    progressLabel: '{{indexed}} of {{expected}} records indexed',
    states: {
      building: 'Building',
      active: 'Active',
      retired: 'Retired',
    },
    status: 'Indexing queue (synthetic)',
    pending: 'Pending',
    failed: 'Failed',
    stored: 'Stored',
    empty: 'There are no index spaces.',
  },
  sample: {
    title: 'Sample query explanation',
    description:
      'Runs the demo search once and explains each step. Only the lexical step exists; the others are shown as not run.',
    query: 'Sample query',
    placeholder: 'For example: rounding',
    run: 'Explain this query',
    required: 'Enter a query first.',
    steps: 'Pipeline steps',
    step1: 'Authorise the caller and the workspace scope.',
    step2: 'Keep only eligible records: active, visible and not redacted.',
    step3: 'Fetch lexical candidates by exact tokens and score them (synthetic score).',
    step4: 'Dense candidates: not run, no dense index is exposed.',
    step5: 'Fusion of lexical and dense ranks: not run, hybrid does not exist yet.',
    step6: 'Return the ranked records with scores. Titles only are shown here.',
    results: 'Results',
    caption: 'Lexical results for the sample query',
    rank: 'Rank',
    memory: 'Memory',
    score: 'Synthetic score',
    none: 'No eligible memory matched. Hidden and redacted records are never counted.',
    note: 'The score is a demo number. It is not a measured relevance or latency value.',
  },
};
