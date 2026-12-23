/**
 * The workout picked with Change on Train, kept in a cookie so it survives moving around the app.
 * It lasts for the day it was picked, and lapses once another workout is finished.
 */
export const PICK_COOKIE = "train_pick";

export const pickValue = (dayId: string, today: string, doneToday: number) => `${dayId}.${today}.${doneToday}`;

export function pickedDay(value: string | undefined, today: string, doneToday: number): string | undefined {
  const [dayId, date, done] = (value ?? "").split(".");
  return dayId && date === today && Number(done) === doneToday ? dayId : undefined;
}
