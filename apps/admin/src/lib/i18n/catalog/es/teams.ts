// Spanish (neutral Latin American, informal "tú") for team picking. Draft: needs review by a native speaker.

import type { teams as source } from "../en/teams";

export const teams: Record<keyof typeof source, string> = {
  "teams.picker.placeholder": "Buscar equipos",
  "teams.picker.placeholderMore": "Agregar equipo",
  "teams.picker.remove": "Quitar {name}",
  "teams.picker.added": "{name} agregado",
  "teams.picker.removed": "{name} quitado",
  "teams.picker.noMatch": "Ningún equipo coincide con “{query}”",
  "teams.picker.noTeams": "Tu empresa todavía no tiene equipos. Los administradores los agregan con una importación.",
  "teams.picker.noTeamsShort": "Todavía no hay equipos",
  "teams.picker.selected": "{count, plural, =0 {Ningún equipo elegido} one {# equipo elegido} other {# equipos elegidos}}",
  "teams.picker.max": "Puedes elegir hasta {count} equipos.",
  "teams.picker.clear": "Borrar",
  "teams.picker.done": "Listo",

  "teams.cell.add": "Agregar equipos",
  "teams.cell.edit": "Equipos de {name}: {teams}. Editar",
  "teams.cell.title": "Equipos de {name}",
  "teams.cell.saved": "Se actualizaron los equipos de {name}.",
  "teams.cell.saveFailed": "No se pudieron actualizar los equipos de {name}. Inténtalo de nuevo.",
  "teams.cell.conflict": "Alguien más acaba de cambiar a {name}. Se muestran sus datos más recientes; inténtalo de nuevo.",

  "teams.scope.all": "Todos los miembros",
  "teams.scope.count": "{count, plural, one {# equipo} other {# equipos}}",
  "teams.scope.aria": "Dipbot considera a: {scope}. Cambiar equipos",
  "teams.scope.title": "Planear para estos equipos",
  "teams.scope.hint": "Dipbot basa los intereses, las ideas y las sugerencias en los miembros de estos equipos. Bórralo para planear para todos los miembros.",
  "teams.scope.changed": "Ahora Dipbot considera a {scope}.",
  "teams.scope.changedAll": "Ahora Dipbot considera a todos los miembros.",

  "teams.event.label": "Equipos",
  "teams.event.hint": "Para quién es el evento. Los conteos de etiquetas y Dipbot usan a los miembros de estos equipos. Déjalo vacío para todos los miembros.",
  "teams.event.counts": "{count, plural, one {Conteos de etiquetas: # miembro de estos equipos.} other {Conteos de etiquetas: # miembros de estos equipos.}}",
  "teams.event.countsFailed": "No se pudieron contar los intereses de estos equipos. Las etiquetas siguen funcionando.",
};
