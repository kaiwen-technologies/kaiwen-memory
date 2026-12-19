import { useParams } from "react-router";
import { WorkspaceDetail } from "./WorkspaceDetail";
import { WorkspaceList } from "./WorkspaceList";

/** `/app/workspaces` (list, search, simulated create and edit) and `/app/workspaces/:workspaceId` (detail). */
export default function Page() {
  const { workspaceId } = useParams();
  return workspaceId ? (
    <WorkspaceDetail workspaceId={workspaceId} />
  ) : (
    <WorkspaceList />
  );
}
