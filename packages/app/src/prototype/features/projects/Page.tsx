import { useParams } from "react-router";
import { ProjectDetail } from "./ProjectDetail";
import { ProjectList } from "./ProjectList";

/** `/app/projects` (list with a workspace filter) and `/app/projects/:projectId` (detail). */
export default function Page() {
  const { projectId } = useParams();
  return projectId ? <ProjectDetail projectId={projectId} /> : <ProjectList />;
}
