"use strict";

const {index} = require("./checks.js");
const {minor} = require("./version-numbers.js");

const locationRefs = ["venue_ref", "track_ref", "layout_ref"];
const eventFields = ["organizers", "designations", ...locationRefs];

function sportingContextChecks(doc, report) {
  const standalone = doc.kind === "event";
  const event = standalone ? doc : doc.event;
  if (minor(doc.orr) < 10) {
    const field = (event && eventFields.find(key => Object.hasOwn(event, key))) ??
      locationRefs.find(key => doc.courses?.some(row => Object.hasOwn(row, key))) ??
      (doc.participants?.some(row => Object.hasOwn(row, "representing_country")) ? "representing_country" : undefined);
    if (field) report(79, field + " requires ORR 0.10");
    return;
  }
  if (!event || (!standalone && !event.organizers && !event.designations)) return;

  const organizations = standalone ? index(doc.organizations, "organization", report) :
    new Map((doc.organizations ?? []).map(row => [row.id, row]));
  if (standalone) for (const {id, parent} of organizations.values()) {
    if (parent !== undefined && !organizations.has(parent)) {
      report(10, "organization " + id + ": unknown organization " + parent);
    }
  }
  const label = (standalone ? "Event " : "Race ") + event.id;
  const organizers = new Set(event.organizers);
  for (const id of organizers) {
    if (!organizations.has(id)) report(104, label + ": unknown organizer " + id);
  }
  for (const {label: designation, by, authority} of event.designations ?? []) {
    const context = label + " designation " + designation + ": ";
    if (!organizations.has(by)) report(104, context + "unknown organization " + by);
    else if ((authority === "organizer") !== organizers.has(by)) {
      report(104, context + authority + " does not match the organizer role of " + by);
    }
  }
}

module.exports = {sportingContextChecks, eventFields, locationRefs};
