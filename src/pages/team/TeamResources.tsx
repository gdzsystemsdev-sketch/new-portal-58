import TeamShellPage from '@/pages/team/TeamShellPage';
import { TEAM_PAGES } from '@/lib/teamPages';

const page = TEAM_PAGES.find((p) => p.path === '/team/resources')!;

export default function TeamResources() {
  return <TeamShellPage page={page} />;
}
