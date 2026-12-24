"use strict";

// A date is a year, a year and month, or a full day, as exact as its source.
// dateRange gives the first and last day it could mean, to compare with. Neither
// is a date to show or store.
function dateRange(text) {
  const match = typeof text === "string" && /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(text);
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(part => part === undefined ? undefined : Number(part));
  if (month !== undefined && (month < 1 || month > 12)) return null;
  // Date.UTC would read the years 0 to 99 as 1900 to 1999. Day 0 is the last of the month before.
  const at = (month, day) => {
    const date = new Date(0);
    date.setUTCFullYear(year, month, day);
    return date.toISOString().slice(0, 10);
  };
  if (month === undefined) return {first:at(0, 1), last:at(11, 31)};
  if (day === undefined) return {first:at(month - 1, 1), last:at(month, 0)};
  return at(month - 1, day) === text ? {first:text, last:text} : null;
}

module.exports = {dateRange};
