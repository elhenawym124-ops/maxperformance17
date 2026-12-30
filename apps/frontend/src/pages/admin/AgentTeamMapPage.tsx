import { Navigate } from "react-router-dom";

/** Legacy entrypoint preserved as a clean redirect into the unified Team Room workspace. */
export default function AgentTeamMapPage() {
  return <Navigate to="/admin/team-room?view=map" replace />;
}
