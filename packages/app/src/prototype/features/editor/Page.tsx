import type { Memory } from '@kaiwen-technologies/api-client';
import * as React from 'react';
import { useParams } from 'react-router';
import { PageHeader, QueryBoundary, useDemo, useProtoQuery } from '../../shell';
import { MemoryForm } from './Form';

/** Memory editor: a new memory at `/app/memories/new`, or the memory of the address at `/app/memories/:memoryId/edit`. */
export default function Page() {
  const { memoryId } = useParams();
  return (
    <div className="flex flex-col gap-4" data-screen="editor">
      <PageHeader screen="editor" />
      {memoryId ? <EditExisting memoryId={memoryId} /> : <MemoryForm memory={null} />}
    </div>
  );
}

function EditExisting({ memoryId }: { memoryId: string }) {
  const demo = useDemo();
  const query = useProtoQuery<Memory>({
    operationId: 'get_memory',
    path: { workspace_id: demo.workspaceId, memory_id: memoryId },
  });
  const { refetch } = query;
  const reload = React.useCallback(async () => (await refetch()).data, [refetch]);
  return (
    <QueryBoundary query={query}>
      {(memory) => <MemoryForm key={memory.id} memory={memory} reload={reload} />}
    </QueryBoundary>
  );
}
