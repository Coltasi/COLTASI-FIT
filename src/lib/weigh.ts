/** Weigh-in days: Monday and Thursday. One place to change it for the whole app. */
export const WEIGH_DOWS = [1, 4]; // getUTCDay(): 0 = Sunday
export const WEIGH_LABEL = "Mon and Thu";

export const isWeighDay = (day: string) => WEIGH_DOWS.includes(new Date(day + "T12:00:00Z").getUTCDay());
