// Shared server-copy localization (issue #259 backend phase, docs/design/backend-i18n.md). Domain only: no callables.
export { intlTag, isLocale, localeOrDefault, type Locale } from "./domain/locale";
export { checkCatalogs, splitAround, translator, type Catalogs } from "./domain/catalog";
export { ERROR_MESSAGES, errorMessageDetails } from "./domain/errorMessages";
