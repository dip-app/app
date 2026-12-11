"use client";
// @i18n-migrated

import { Ideas } from "@/components/Ideas";
import { Shell } from "@/components/Shell";
import { TeamScopeButton } from "@/components/TeamPicker";
import { toast } from "@/components/Toast";
import { useLoad } from "@/components/useLoad";
import { t } from "@/lib/aiStrings";
import { useDipbotTeams } from "@/lib/dipbotScope";
import { t as tText } from "@/lib/i18n";

/** Header control: which teams' members Dipbot plans for on this page (all members by default). Hidden without teams. */
function DipbotTeamScope() {
  const company = useLoad((a) => a.companyInfo(), "company");
  const [teamIds, setTeamIds] = useDipbotTeams();
  const teams = company.data?.teams ?? [];
  if (teams.length === 0) return null;
  return (
    <TeamScopeButton teams={teams} value={teamIds} title={tText("teams.scope.title")} hint={tText("teams.scope.hint")}
      onChange={(next) => {
        setTeamIds(next);
        const names = teams.filter((team) => next.includes(team.id)).map((team) => team.name);
        toast(names.length ? tText("teams.scope.changed", { scope: names.join(", ") }) : tText("teams.scope.changedAll"));
      }} />
  );
}

export default function IdeasPage() {
  return (
    <Shell title={t("page.title")} subtitle={t("page.subtitle")} brief={t("page.brief")} requires="ai.generate" action={<DipbotTeamScope />}>
      <Ideas />
    </Shell>
  );
}
