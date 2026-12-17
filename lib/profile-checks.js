"use strict";

const {index, ratingDimensions, checkRatingValues} = require("./checks.js");

function profileChecks(doc, report) {
  index(doc.contexts, "profile context", report);

  // A syntactically valid URI can still have a host or port a browser rejects.
  // Do not print URL contents in errors since they may include query strings.
  function webURL(value, path) {
    if (value === undefined) return;
    try { new URL(value); }
    catch { report(87, path + " is not a usable web URL"); }
  }
  function aliases(person, path) {
    for (const [i, alias] of (person.aliases ?? []).entries()) webURL(alias.url, path + "/aliases/" + i + "/url");
  }
  function ranks(row, path, pairs) {
    for (const [rank, size] of pairs) {
      if (row[rank] > row[size]) report(46, path + "/" + rank + " exceeds " + size);
    }
  }

  webURL(doc.photo, "/photo");
  for (const [i, link] of (doc.links ?? []).entries()) webURL(link.url, "/links/" + i + "/url");
  aliases(doc.participant, "/participant");
  const sections = [[doc, ""], ...(doc.contexts ?? []).map((context, i) => [context, "/contexts/" + i])];
  for (const [scope, path] of sections) {
    for (const [i, rating] of (scope.ratings ?? []).entries()) {
      const label = path + "/ratings/" + i;
      const dims = ratingDimensions(rating, label + ": ", report);
      if (rating.dimensions && dims.size !== rating.dimensions.length) report(1, label + ": repeated dimension key");
      for (const [j, dimension] of (rating.dimensions ?? []).entries()) {
        webURL(dimension.url, label + "/dimensions/" + j + "/url");
      }
      checkRatingValues(rating.values, dims, label + "/values: ", report);
      for (const [j, row] of (rating.history ?? []).entries()) {
        checkRatingValues(row.values, dims, label + "/history/" + j + "/values: ", report);
      }
    }
    for (const key of ["results", "standings", "awards", "head_to_head"]) {
      for (const [i, row] of (scope[key] ?? []).entries()) webURL(row.url, path + "/" + key + "/" + i + "/url");
    }
    for (const [i, result] of (scope.results ?? []).entries()) {
      ranks(result, path + "/results/" + i, [["position", "of"], ["qualifying", "qualifying_of"], ["speed_position", "speed_of"]]);
    }
    for (const [i, standing] of (scope.standings ?? []).entries()) {
      ranks(standing, path + "/standings/" + i, [["position", "of"]]);
    }
    for (const [i, matchup] of (scope.head_to_head ?? []).entries()) {
      aliases(matchup.opponent, path + "/head_to_head/" + i + "/opponent");
    }
  }
}

module.exports = {profileChecks};
