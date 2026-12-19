/** Product prototype strings: activity. Owned by the activity feature. */
export const activityEn = {
  title: 'Activity',
  description: 'Recent changes, sessions and operations in this workspace.',
  filter: {
    label: 'Type of activity',
    all: 'All types',
    hint: 'The filter applies to the page you are on.',
  },
  types: {
    commit: 'Change',
    session_start: 'Session started',
    session_end: 'Session ended',
    checkpoint: 'Checkpoint',
    context: 'Context',
    operation: 'Operation',
    backup: 'Backup',
  },
  empty: {
    title: 'No activity yet',
    body: 'Nothing has happened in this workspace yet.',
    filteredTitle: 'No activity of this type here',
    filteredBody: 'Choose another type, or look at the next page.',
  },
  feed: 'Recent activity, newest first',
  pagination: 'Activity pages',
  newer: 'Newer',
  older: 'Older',
  page: 'Page {{page}}',
  open: {
    commit: 'Open the commit: {{title}}',
    session: 'Open the session: {{title}}',
    other: 'Open the related page: {{title}}',
  },
  view: { commit: 'View commit', session: 'View session', other: 'View' },
};
