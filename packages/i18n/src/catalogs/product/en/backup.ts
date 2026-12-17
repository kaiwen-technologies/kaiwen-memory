/** Product prototype strings: backup and export. Owned by the backup feature. */
export const backupEn = {
  title: 'Backup and export',
  description: 'Backup status, history, what an export contains and how restore works.',
  boundary: {
    title: 'Backup and restore run outside this interface',
    body: 'Creating a backup needs the owner credential and restoring is an owner-offline command-line operation with the daemon stopped. This screen never creates, restores, overwrites or deletes a backup and never runs a command. The only action here, verifying a backup, is simulated.',
  },
  status: {
    title: 'Backup status',
    description: 'Synthetic backup history of the demo vault.',
    latest: 'Latest backup',
    latestValue: '{{when}} ({{date}})',
    count: 'Backups listed',
    verified: 'Verified backups',
    unverified: 'Not verified or failed',
    none: 'No backup exists yet.',
    noneBody: 'Create one with the command-line tool shown below.',
    latestUnverified: 'The latest backup has not been verified.',
    latestFailed: 'Verification of the latest backup failed.',
    latestVerified: 'The latest backup was verified.',
  },
  history: {
    title: 'Backup history',
    description: 'Synthetic backups. Sizes and counts are demo values, not measurements.',
    table: 'Backup history',
    id: 'Backup',
    created: 'Created',
    kind: 'Kind',
    size: 'Size',
    memories: 'Memories',
    commits: 'Commits',
    schema: 'Schema',
    verified: 'Verification',
    action: 'Action',
    manual: 'Manual',
    scheduled: 'Scheduled',
    verifiedYes: 'Verified',
    verifiedNo: 'Verification failed',
    verifiedUnknown: 'Not verified',
    verify: 'Verify (simulated)',
    verifyFor: 'Verify backup {{id}} (simulated)',
    verifying: 'Verifying',
    verifiedToast: 'Backup {{id}} verified (simulated).',
    verifyFailed: 'Backup {{id}} could not be verified.',
    verifyFailedBody: 'Nothing was applied. Error code: {{code}}. Try again.',
    simulatedNote:
      'Verification here is simulated: it marks the demo record as verified and checks no file.',
    empty: 'No backups to list.',
  },
  export: {
    title: 'What an export contains',
    description: 'A backup is a complete snapshot of the vault, not a selection.',
    contains: 'Contents',
    containsBody:
      'The whole vault database, not a selection: the memories with their full history and the records stored with them in the vault. The command reports the size, the schema version and a SHA-256 digest.',
    sensitive: 'Treat it as sensitive',
    sensitiveBody:
      'A backup holds memory content and may hold text that was later redacted. It is not encrypted by this application. Keep backups private and delete or rotate old ones deliberately; they are never deleted automatically.',
    notIncluded: 'Not included',
    notIncludedBody:
      'Restore issues fresh credentials, so do not rely on a backup to recover tokens.',
  },
  restore: {
    title: 'Restore and recovery',
    description: 'Restore is a protected, owner-offline operation.',
    ownership: 'Ownership',
    ownershipBody:
      'Only the vault owner, working locally with the daemon stopped, can restore. There is no restore over the network and none from this interface.',
    safety: 'Safe by construction',
    safetyBody:
      'Restore writes into a new directory with fresh credentials and never overwrites an existing vault. It uses the vault in use as a freshness reference, applies recorded redactions again, and refuses a stale, diverged or unverifiable ledger.',
    recovery: 'Recovery steps',
    recoveryBody:
      'Stop the daemon, restore the chosen backup into a new directory, check it, then point the application at the restored vault. Keep the old vault until you are satisfied.',
    redactions:
      'If content was redacted after a backup was taken, that older backup can still contain it. Delete or rotate such backups yourself.',
  },
  commands: {
    title: 'Command-line reference',
    description:
      'Shown as text for copying. This demo never runs them, and the paths are placeholders.',
    label: 'Terminal',
    copy: 'Copy commands',
    copied: 'Copied',
    create: 'Create a backup',
    list: 'List backups in the vault directory',
    restore: 'Restore into a new directory',
  },
};
