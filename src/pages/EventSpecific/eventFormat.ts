import type { EventData } from "../../types";

/** Event types with a start and end time */
const REGULAR_TIME_EVENT_TYPES = ["casual", "casualTrade", "tradeDay"];
/** Event types with a registration time and a start time */
const REGISTRATION_TIME_EVENT_TYPES = [
  "preRelease",
  "leagueChallenge",
  "leagueCup",
  "casualTournament",
];

const EVENT_TYPE_NAMES: Record<string, string> = {
  casual: "Casual",
  casualTrade: "Casual & Trade Day",
  tradeDay: "Trade Day",
  casualTournament: "Casual Turnering",
  preRelease: "Pre-Release",
  leagueChallenge: "League Challenge",
  leagueCup: "League Cup",
};

/** "leagueCup" → "League Cup" */
export const eventTypeName = (type: string | undefined) =>
  (type && EVENT_TYPE_NAMES[type]) || type;

/** "2026-12-11" → "11.12.2026" */
export const formatEventDate = (date: string | undefined) =>
  (date ?? "").split("-").reverse().join(".");

/** The time line under the title, or "" when the times aren't filled in */
export const eventTimeInfo = (data: EventData | undefined) => {
  if (!data) return "";
  if (REGULAR_TIME_EVENT_TYPES.includes(data.typeOfEvent)) {
    if (!data.startTime || !data.endTime) return "";
    return `Event Tid: ${data.startTime} - ${data.endTime}`;
  }
  if (REGISTRATION_TIME_EVENT_TYPES.includes(data.typeOfEvent)) {
    if (!data.registrationTime || !data.startTime) return "";
    return `Registrering: ${data.registrationTime} - Event Start: ${data.startTime}`;
  }
  return "";
};
