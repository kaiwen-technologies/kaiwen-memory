/** Product prototype strings: operations. Owned by the operations feature. */
export const operationsEn = {
  title: 'Operations and recovery',
  description: 'Writes whose outcome is known, pending or unknown.',
  notice: {
    title: 'Simulated recovery',
    body: 'Operations are synthetic demo records. Checking a status asks the demo store only. Nothing is ever replayed automatically, and owner-only recovery actions are not offered here.',
  },
  list: {
    title: 'Operation history',
    caption: 'Operations of this workspace',
    id: 'Operation',
    tool: 'Tool',
    state: 'State',
    result: 'Result',
    when: 'Committed',
    select: 'Show operation {{id}}',
    selected: 'selected',
    empty: 'There are no operations to show.',
    redactedTool: 'Redacted',
    notCommitted: 'Not committed',
    pending: 'Pending',
    committed: 'Committed',
    never: 'Not committed yet',
  },
  detail: {
    title: 'Operation {{id}}',
    none: 'Select an operation to see what it means.',
    tool: 'Tool',
    session: 'Session',
    generation: 'Generation',
    currentGeneration: 'Current generation',
    resultRef: 'Result reference',
    recorded: 'Recorded by the daemon',
    yes: 'Yes',
    no: 'No',
    redactedTitle: 'Details redacted',
    redactedBody: 'The details of this operation were redacted. Only its state remains.',
    generationChanged:
      'The generation changed since this operation ran, so a retry could meet a different state.',
  },
  explain: {
    confirmed: {
      title: 'The outcome is known',
      body: 'The daemon confirmed this operation. Nothing needs to be done.',
    },
    dispatched: {
      title: 'The operation was sent and is still pending',
      body: 'No answer has arrived yet. Wait, then check the status. Do not send the same change again as a new request.',
    },
    unknown: {
      title: 'UnknownOutcome: nobody knows whether this was applied',
      why: 'Why: the request left the client, but the acknowledgement was lost (for example a timeout). The write may or may not have been committed. Only the daemon knows, and a guess is never safe.',
      safeTitle: 'What is safe',
      safe1: 'Check the status of this operation. It only reads.',
      safe2:
        'If the status stays unknown, repeat the same request with the same idempotency key. The daemon applies it at most once.',
      unsafeTitle: 'What is not safe',
      unsafe1: 'Sending the change again with a new idempotency key: it could be applied twice.',
      unsafe2: 'Assuming it failed, or assuming it worked, without checking.',
      key: 'The idempotency key of the original request is kept by the client that sent it. This screen does not hold it, so it can only check the status.',
    },
  },
  check: {
    action: 'Check status (simulated)',
    running: 'Checking',
    key: 'Idempotency key of this check: {{key}}',
    resolved: 'Status checked: the operation was not committed. Nothing was applied.',
    errorTimeout:
      'No answer arrived, so the status check itself is unknown. It only reads state; you can safely check again.',
    errorForbidden:
      'You are not authorised to check or recover operations. Ask an owner; this screen offers no owner-only actions.',
    errorConflict: 'The outcome of this operation is already known. Reload the list to see it.',
    errorOther: 'The check failed ({{code}}). You can try again.',
    done: 'The status check finished.',
  },
  guidance: {
    title: 'Recovery guidance',
    step1: 'Read the state first: confirmed, pending (dispatched) or unknown outcome.',
    step2: 'For an unknown outcome, check the status before doing anything else.',
    step3: 'Retry only with the same idempotency key, never a new one.',
    step4: 'Never replay automatically. A person decides, after reading the status.',
    step5: 'Recovery that needs the owner stays with the owner.',
  },
  errors: {
    title: 'Common error answers',
    conflictTitle: 'Conflict (the record changed)',
    conflictBody:
      'Someone else changed the record after you read it. Nothing was overwritten. Reload it, review the new revision and apply your change again.',
    authTitle: 'Not authorised',
    authBody:
      'Your access does not allow this action. The answer does not say whether the record exists. Ask an owner for access; do not retry.',
    timeoutTitle: 'Timeout (outcome unknown)',
    timeoutBody:
      'The request may or may not have been applied. Check the operation status, then retry only with the same idempotency key.',
    staleTitle: 'Stale plan or conflict',
    staleBody:
      'The state the plan was based on has moved. Build a new plan from the current state; do not force the old one.',
  },
};
