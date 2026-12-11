// English copy for team picking (components/TeamPicker.tsx): the Members Teams cell, the event editor's Teams field
// and the Dipbot team scope. Keys start with "teams.". US English, no em dashes. See docs/design/admin-i18n.md.

export const teams = {
  // The picker
  "teams.picker.placeholder": "Search teams",
  "teams.picker.placeholderMore": "Add a team",
  "teams.picker.remove": "Remove {name}",
  "teams.picker.added": "{name} added",
  "teams.picker.removed": "{name} removed",
  "teams.picker.noMatch": "No team matches “{query}”",
  "teams.picker.noTeams": "Your company has no teams yet. Admins add them with an import.",
  "teams.picker.noTeamsShort": "No teams yet",
  "teams.picker.selected": "{count, plural, =0 {No teams chosen} one {# team chosen} other {# teams chosen}}",
  "teams.picker.max": "You can choose up to {count} teams.",
  "teams.picker.clear": "Clear",
  "teams.picker.done": "Done",

  // Members table
  "teams.cell.add": "Add teams",
  "teams.cell.edit": "Teams for {name}: {teams}. Edit",
  "teams.cell.title": "Teams for {name}",
  "teams.cell.saved": "Teams updated for {name}.",
  "teams.cell.saveFailed": "Couldn’t update the teams for {name}. Try again.",
  "teams.cell.conflict": "Someone else just changed {name}. Their latest details are shown; try again.",

  // Scope control (Dipbot page)
  "teams.scope.all": "All members",
  "teams.scope.count": "{count, plural, one {# team} other {# teams}}",
  "teams.scope.aria": "Dipbot looks at: {scope}. Change teams",
  "teams.scope.title": "Plan for these teams",
  "teams.scope.hint": "Dipbot bases interests, ideas and suggestions on these teams’ members. Clear it to plan for all members.",
  "teams.scope.changed": "Dipbot now looks at {scope}.",
  "teams.scope.changedAll": "Dipbot now looks at all members.",

  // Event editor
  "teams.event.label": "Teams",
  "teams.event.hint": "Who the event is for. Tag counts and Dipbot use these teams’ members. Leave it empty for all members.",
  "teams.event.counts": "{count, plural, one {Tag counts: # member of these teams.} other {Tag counts: # members of these teams.}}",
  "teams.event.countsFailed": "Couldn’t count these teams’ interests. Tags still work.",
};
