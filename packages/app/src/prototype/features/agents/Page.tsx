import { useParams } from 'react-router';
import { AgentDetail } from './AgentDetail';
import { AgentList } from './AgentList';

/** `/app/agents` (list with integration status) and `/app/agents/:agentId` (detail and connection guidance). */
export default function Page() {
  const { agentId } = useParams();
  return agentId ? <AgentDetail agentId={agentId} /> : <AgentList />;
}
