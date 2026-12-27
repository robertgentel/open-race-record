"use strict";

const {readdir, readFile, lstat} = require("node:fs/promises");
const {dirname, join} = require("node:path");
const data = require("./data.js");
const {parse, normalizeMember} = require("./records.js");
const {checkFiles} = require("./files.js");
const {verifyHistory} = require("./legacy-history.js");
const {pack, unpack, manifestPath, digest, limit, maxFiles, encode} = require("./zip.js");

const jsonBytes = value => encode(JSON.stringify(value, null, 2) + "\n");
const {minor, supports} = require("./version-numbers.js");
const {eventGraph} = require("./events.js");
const newer = (member, collection) => Number(member.split(".")[1]) > Number(collection.split(".")[1]);

function checkPath(path) {
  if (typeof path !== "string" || /[\\:\0]/.test(path) ||
      path.split("/").some(part => !part || part === "." || part === "..")) {
    throw Error("Invalid collection path: " + String(path));
  }
}

async function loadFiles(input) {
  if (input instanceof Map) return new Map(input);
  if (input instanceof Uint8Array || input instanceof ArrayBuffer) return unpack(input);
  const info = await lstat(input);
  if (info.isFile()) {
    if (info.size > limit) throw Error("Collection too large");
    return unpack(await readFile(input));
  }
  if (!info.isDirectory()) throw Error("Expected a ZIP file or collection directory");
  const files = new Map();
  let size = 0;
  async function scan(prefix) {
    const items = await readdir(join(input, prefix), {withFileTypes:true});
    for (const item of items.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
      const path = prefix + item.name;
      checkPath(path);
      if (item.isDirectory()) await scan(path + "/");
      else {
        if (!item.isFile()) throw Error("Unsupported collection entry: " + path);
        const file = join(input, path);
        size += (await lstat(file)).size;
        if (files.size >= maxFiles || size > limit) throw Error("Collection too large");
        files.set(path, await readFile(file));
      }
    }
  }
  await scan("");
  return files;
}

function checkFileset(files) {
  let size = 0;
  for (const [path, bytes] of files) {
    checkPath(path);
    if (!(bytes instanceof Uint8Array)) throw Error("Expected bytes for " + path);
    size += bytes.length;
  }
  if (files.size > maxFiles || size > limit) throw Error("Collection too large");
}

function rejectCorrectionTrail(kind) {
  if (kind === "changes" || kind === "history") {
    throw Error("Keep ORR Changes and History in standalone files because they can contain private prior values");
  }
}

function member(bytes, path) {
  try {
    const original = parse(bytes);
    rejectCorrectionTrail(original?.kind);
    const doc = ["0.2", "0.3"].includes(original?.orr) ? data.upgrade(original) : normalizeMember(original);
    const kind = doc.kind ?? "race";
    if (kind === "entries") throw Error("Private entries cannot be shared in a collection");
    const id = kind === "race" ? doc.event.id : kind === "season" ? `${(doc.calendar ?? doc.series).id}/${doc.season.id}` : doc.id;
    const version = kind === "rules" ? doc.version : undefined;
    return {doc, kind, id, version, marker:original.orr};
  } catch (error) {
    throw Error(`${path}: ${error.message}`);
  }
}

async function verifyFileset(files, audit, root = "") {
  checkFileset(files);
  const raw = files.get(manifestPath);
  if (!raw) throw Error("Missing collection manifest");
  const manifest = parse(raw);
  if (!supports(manifest?.orr) || manifest.kind !== "collection" || !Array.isArray(manifest.files)) {
    throw Error("Invalid collection manifest");
  }
  // Older packages could carry descriptive fields this version would refuse.
  // Their files still verify, so report the manifest without rejecting it.
  const manifestIssues = data.validate(manifest).errors.map(message => "Manifest " + root + manifestPath + ": " + message);
  const paths = new Set([manifestPath]), nested = new Map();
  for (const entry of manifest.files) {
    const path = entry?.path;
    checkPath(path);
    if (entry.url !== undefined || paths.has(path)) throw Error("External or duplicate collection member: " + path);
    const bytes = files.get(path);
    if (!bytes || await digest(bytes) !== entry.sha256) throw Error("Missing or changed file: " + path);
    paths.add(path);
  }
  for (const entry of manifest.files) {
    if (entry.kind !== "collection") continue;
    if (!entry.path.endsWith("/" + manifestPath)) throw Error("Expected a nested directory manifest: " + entry.path);
    const prefix = entry.path.slice(0, -manifestPath.length);
    const contents = new Map();
    for (const [path, bytes] of files) {
      if (!path.startsWith(prefix)) continue;
      if (path !== entry.path && paths.has(path)) throw Error("Repeated nested collection path: " + path);
      paths.add(path);
      contents.set(path.slice(prefix.length), bytes);
    }
    const result = await verifyFileset(contents, audit, root + prefix);
    if (entry.id !== result.manifest.id || newer(result.manifest.orr, manifest.orr)) {
      throw Error("Wrong nested collection identity or version: " + entry.path);
    }
    manifestIssues.push(...result.manifestIssues);
    nested.set(entry.path, {prefix, records:result.records});
  }
  if (paths.size !== files.size) throw Error("Unlisted collection files");

  const records = new Map();
  if (manifest.layout) {
    const layouts = {meet:data.openMeet, registry:data.openRegistry};
    if (!Object.hasOwn(layouts, manifest.layout)) throw Error("Unsupported collection layout");
    const open = layouts[manifest.layout];
    records.set(manifestPath, await (await open(path => files.get(path))).assemble());
  } else {
    if (typeof manifest.id !== "string" || !manifest.id.trim()) throw Error("Expected a collection ID");
    const histories = [];
    for (const entry of manifest.files) {
      if (entry.kind === "evidence") {
        if (!supports(manifest.orr, 10) || !["public","private"].includes(entry.visibility) ||
            !entry.path.startsWith("evidence/") || entry.path.endsWith(".orr.json")) {
          throw Error("Invalid evidence member: " + entry.path);
        }
        audit?.evidence.set(root + entry.path, entry);
        continue;
      }
      if (entry.kind === "history") {
        const history = parse(files.get(entry.path));
        if (minor(history?.orr) >= 11) rejectCorrectionTrail("history");
        histories.push({entry, history});
        continue;
      }
      if (nested.has(entry.path)) {
        const {prefix, records:children} = nested.get(entry.path);
        for (const [path, doc] of children) records.set(prefix + path, doc);
        continue;
      }
      const {doc, kind, id, version, marker} = member(files.get(entry.path), entry.path);
      // An interpretation without an ID can be listed under the race it describes, as Changes addresses it.
      const listed = kind === "interpretation" && id === undefined && entry.id !== undefined ? doc.about.race : id;
      if (kind !== entry.kind || listed !== entry.id || version !== entry.version) throw Error("Wrong manifest identity: " + entry.path);
      if (newer(marker, manifest.orr)) throw Error("Collection version predates " + entry.path);
      records.set(entry.path, doc);
    }
    const historyTargets = new Set();
    for (const {entry:side, history} of histories) {
      const record = records.get(side.for);
      const target = manifest.files.find(entry => entry.path === side.for);
      if (!record || !target || target.id !== side.id || historyTargets.has(side.for) || !/^[0-9a-f]{64}$/.test(side.head ?? "")) {
        throw Error("Invalid history target: " + side.path);
      }
      const visit = audit?.history(root + side.for, root);
      await verifyHistory({record, history, head:side.head}, side.head, visit);
      historyTargets.add(side.for);
    }
    if (manifest.missing_races !== undefined) {
      await data.readSeason(pack(Object.fromEntries(files)));
    }
  }
  if (audit) {
    if (manifest.layout) audit.roots.set(root + manifestPath, root);
    else for (const entry of manifest.files) {
      if (records.has(entry.path)) audit.roots.set(root + entry.path, root);
    }
  }
  if ([...records.values()].some(doc => doc.kind === "event")) {
    // A standalone history stores just the edited document and its undo chain.
    const historyOnly = manifest.files.length === 2 && manifest.files.some(f => f.kind === "history");
    eventGraph(records.values(), {partial:historyOnly});
  }
  const races = [...records].filter(([, doc]) => (doc.kind ?? "race") === "race");
  const {warnings} = await data.inspectRaces(races);
  return {manifest, records, manifestIssues, warnings:root ? warnings : [...manifestIssues, ...warnings]};
}

async function verifyCollection(input) {
  const {manifest, records, warnings} = await verifyFileset(await loadFiles(input));
  return {manifest, records, warnings};
}

async function auditCollection(input) {
  const {archiveAudit} = require("./archive-audit.js");
  const files = await loadFiles(input);
  const audit = archiveAudit(files);
  const {records, warnings} = await verifyFileset(files, audit);
  return {...await audit.check(records), warnings};
}

async function refreshCatalogueFile(path) {
  const catalogue = data.normalize(parse(await readFile(path)));
  if (catalogue.kind !== "catalogue") throw Error("Expected an ORR catalogue");
  const collections = new Map();
  async function* records() {
    for (const entry of catalogue.races) {
      const {path:local, member} = entry.record ?? {};
      if (!local) continue;
      const source = join(dirname(path), local);
      if (!member) {
        yield [entry.id, {record:parse(await readFile(source))}];
        continue;
      }
      if (!collections.has(source)) {
        const files = await loadFiles(source);
        collections.set(source, {files, ...await verifyFileset(files)});
      }
      const {files, manifest, records:checked} = collections.get(source);
      if (!checked.has(member) || member === manifestPath) throw Error(`Catalogue entry ${entry.id}: unknown race member ${member}`);
      const revision = manifest.files.find(row => row.kind === "history" && row.for === member)?.head;
      yield [entry.id, {record:parse(files.get(member)), revision}];
    }
  }
  // Remote entries may have been refreshed from a verified external source.
  return data.refreshCatalogue(catalogue, records(), {partial:true});
}

async function packCollection(input, {id, name = id, evidence = []} = {}) {
  if (!Array.isArray(evidence) || new Set(evidence).size !== evidence.length) throw Error("Expected unique evidence paths");
  const attachments = new Set(evidence);
  const files = await loadFiles(input);
  checkFileset(files);
  if (!files.has(manifestPath)) {
    if (typeof id !== "string" || !id.trim()) throw Error("Supply a collection ID when creating a manifest");
    if (!files.size) throw Error("Expected at least one collection record");
    const entries = [];
    let minor = 4;
    const children = [...files.keys()].filter(path => path.endsWith("/" + manifestPath));
    const prefixes = children.map(path => path.slice(0, -manifestPath.length));
    for (const [path, bytes] of files) {
      if (prefixes.some(prefix => path.startsWith(prefix) && path !== prefix + manifestPath)) continue;
      let identity;
      if (attachments.delete(path)) {
        entries.push({path, kind:"evidence", visibility:"private", sha256:await digest(bytes)});
        minor = Math.max(minor, 10);
        continue;
      }
      if (children.includes(path)) {
        const subManifest = parse(bytes);
        if (!supports(subManifest?.orr) || subManifest.kind !== "collection") throw Error("Invalid nested manifest: " + path);
        identity = {kind:"collection", id:subManifest.id, marker:subManifest.orr};
      } else identity = member(bytes, path);
      const {kind, id, version, marker} = identity;
      minor = Math.max(minor, Number(marker.split(".")[1]));
      entries.push({path, kind, ...(id !== undefined && {id}), ...(version !== undefined && {version}), sha256:await digest(bytes)});
    }
    if (attachments.size) throw Error("Missing evidence file: " + [...attachments][0]);
    files.set(manifestPath, jsonBytes({orr:"0." + minor, kind:"collection", id, name, files:entries}));
  } else if (id !== undefined || name !== undefined || evidence.length) throw Error("An existing collection supplies its own ID and name");
  await verifyFileset(files);
  return pack(Object.fromEntries(files));
}

function editRacers(registry, decision, key) {
  if (registry?.kind !== "racers") throw Error("Expected an ORR racers record");
  const doc = structuredClone(data.normalize(registry));
  doc[key] ??= [];
  doc[key].push(structuredClone(decision));
  return data.normalize(doc);
}

function mergeRacers(registry, decision) {
  return editRacers(registry, decision, "merges");
}

function splitRacers(registry, decision) {
  return editRacers(registry, decision, "splits");
}

function registryPrivacy(registry, raceId) {
  if (!registry) return {privateIds:new Set(), links:new Set()};
  if (registry.kind !== "racers") throw Error("Expected an ORR racers record for privacy decisions");
  registry = data.normalize(registry);
  const privateIds = new Set(registry.racers.filter(racer => racer.private === true).map(racer => racer.id));
  const aliases = new Map();
  for (const {from, into} of registry.merges ?? []) {
    if (!aliases.has(into)) aliases.set(into, []);
    aliases.get(into).push(from);
  }
  for (const id of privateIds) for (const from of aliases.get(id) ?? []) privateIds.add(from);
  const links = new Set();
  function add(id, entries) {
    for (const {race, participant} of entries ?? []) {
      if (race === raceId && privateIds.has(id)) links.add(participant);
    }
  }
  if (raceId !== undefined) {
    for (const racer of registry.racers) add(racer.id, racer.entries);
    for (const split of registry.splits ?? []) add(split.into, split.entries);
  }
  return {privateIds, links};
}

function printedIdentity(value) {
  return typeof value === "string" ? value.normalize("NFKD").replace(/\p{M}/gu, "").trim().replace(/\s+/gu, " ").toUpperCase() : "";
}

function identityText(person) {
  return [...[person.id, person.ref].filter(textualId), person.name, person.callsign, ...(person.aliases ?? []),
    ...(person.names ?? []).map(item => item.name), ...(person.callsigns ?? []).map(item => item.callsign)];
}

function textualId(value) {
  return !/^\p{Nd}+$/u.test(printedIdentity(value));
}

// Legacy as_published keys and untyped headings have no formal vocabulary.
function printedRole({role, label}) {
  if (role) return role;
  const key = printedIdentity(label).replace(/[ _-]/g, "");
  if (/^(?:POINTS?|PTS|PLACE|POSITION|POS|RANK|TOTALS?|SCORE|LAPS?|GAP|INTERVAL|STATUS|RESULTS?|PENALTIES|PENALTY|TOTALPOINTS)$/.test(key) ||
      /^(?:TOTAL|BEST|FASTEST|ELAPSED|FINISH|RACE|LAP|BESTLAP|FASTESTLAP|CORRECTED|PUBLISHED)?(?:TIME|LAP|GAP|INTERVAL)(?:S|MS|SECONDS)?$/.test(key)) return "result";
  if (/^(?:RACER|PILOT|DRIVER|PARTICIPANT|LOCAL|REGISTRY)?(?:NAME|FULLNAME|CALLSIGN|ID|REF)$/.test(key) ||
      /^(?:RACER|PILOT|DRIVER|PARTICIPANT|LOCAL|REGISTRY)$/.test(key)) return "participant";
}

function redactedCopy(record, {registry, removedParticipants = []} = {}) {
  rejectCorrectionTrail(record?.kind);
  const doc = structuredClone(data.normalize(record));
  if (doc.kind === "entries") throw Error("A private registration record has no redacted copy");
  if (doc.kind === "collection") throw Error("Pack a new collection from redacted copies instead");
  const {privateIds, links} = registryPrivacy(doc.kind === "racers" ? doc : registry, doc.event?.id);
  // Seasons can use registry IDs directly. With a roster, local IDs
  // belong to a different namespace even when their spelling matches.
  const removed = new Set(removedParticipants);
  const withLocalRoster = doc.kind !== "season" || doc.participants;
  const hidden = withLocalRoster ? new Set((doc.participants ?? []).filter(participant =>
    links.has(participant.id) || privateIds.has(participant.ref)).map(participant => participant.id)) : privateIds;
  for (const participant of doc.participants ?? []) if (removed.has(participant.ref)) removed.add(participant.id);
  const withheld = new Set([...hidden, ...removed]);
  if (doc.kind === "profile" && privateIds.has(doc.participant.ref ?? doc.participant.id)) {
    throw Error("A private racer profile has no redacted copy");
  }
  // Collect before removing anything. A later private citation overrides
  // an earlier public one, including when the two are in different sections.
  const sources = new Set();
  const citationKeys = ["url", "file", "archive", "sha256"];
  function collect(value) {
    if (!value || typeof value !== "object") return;
    if (marked(value)) {
      for (const key of citationKeys) if (typeof value[key] === "string") sources.add(value[key]);
    }
    for (const child of Object.values(value)) collect(child);
  }
  collect(doc);
  if (doc.kind === "racers") {
    doc.racers = doc.racers.filter(racer => !privateIds.has(racer.id));
    for (const key of ["merges", "splits"]) {
      if (doc[key]) doc[key] = doc[key].filter(({from, into}) => !privateIds.has(from) && !privateIds.has(into));
    }
  }

  function marked(item) {
    return item?.private === true || item?.visibility === "private";
  }
  function privateSource(item) {
    return citationKeys.some(key => sources.has(item?.[key]));
  }
  if (marked(doc)) throw Error("A private record has no redacted copy");

  for (const session of doc.sessions ?? []) {
    for (const heat of session.heats ?? []) {
      for (const sprint of heat.sprints ?? []) {
        // Points follow the original order and may cover only the leaders.
        if (sprint.points) sprint.points = sprint.points.filter((_, i) => !withheld.has(sprint.order[i]));
        sprint.order = sprint.order.filter(id => !withheld.has(id));
      }
      for (const control of heat.race_control ?? []) {
        if (control.participants) control.participants = control.participants.filter(id => !withheld.has(id));
      }
    }
  }

  const localPeople = new Map((doc.participants ?? []).map(person => [person.id, person]));
  const organizations = new Map((doc.organizations ?? []).map(org => [org.id, org]));
  const privateTeam = item => item?.["x-private"] === true;
  const privateOrganizations = [...organizations.values()].filter(privateTeam);
  const privateEntrants = [...localPeople.values()].filter(person => person.type === "team" && privateTeam(person));
  const teamText = new Set([...privateOrganizations, ...privateEntrants].flatMap(identityText).map(printedIdentity).filter(Boolean));
  const hiddenText = new Set([
    ...[...withheld, ...privateIds].filter(textualId),
    ...[...localPeople.values()].filter(person => withheld.has(person.id)).flatMap(identityText),
    ...(registry?.racers ?? []).filter(person => privateIds.has(person.id) || removed.has(person.id))
      .flatMap(identityText)
  ].map(printedIdentity).filter(Boolean));

  function redactPrinted(row, hideCell) {
    if (!row.as_published || typeof row.as_published !== "object" || Array.isArray(row.as_published)) return;
    const cells = Object.entries(row.as_published).filter(([label, value]) => !hideCell(value, label));
    if (cells.length) row.as_published = Object.fromEntries(cells);
    else delete row.as_published;
  }

  const registryPeople = new Map((registry?.racers ?? []).map(person => [person.id, person]));
  const printedRows = new WeakSet();
  // A registry privacy flag can preserve the anonymous published line.
  // Explicit removal always removes the line, even when the name is hidden too.
  for (const scope of [doc, ...(Array.isArray(doc.series) ? doc.series : [])]) {
    for (const table of scope.standings ?? []) {
      const column = table.columns?.findIndex(item => item.role === "participant") ?? -1;
      const roles = table.columns?.map(printedRole);
      const headings = new Map((table.columns ?? []).map((item, i) => [item.label, roles[i]]));
      const privateMember = row => [...(row.members ?? []), ...(localPeople.get(row.participant)?.members ?? [])]
        .some(id => withheld.has(id));
      const affected = row => withheld.has(row.participant) || privateMember(row);
      if (table.columns && column < 0 && table.entries.some(affected)) {
        // Without a designated identity column an affected line cannot be anonymized.
        table.entries = table.entries.filter(row => (row.participant != null || row.org != null) && !affected(row));
        if (!table.entries.length) delete table.columns;
      }
      for (const row of table.entries) {
        const hide = table.columns && hidden.has(row.participant) && !removed.has(row.participant);
        const member = privateMember(row);
        const person = localPeople.get(row.participant);
        const team = organizations.get(row.org) ?? (person?.type === "team" || member ? person : undefined);
        const name = printedIdentity(team?.name);
        const teamHidden = privateTeam(team);
        const racer = registryPeople.get(person?.ref ?? (!withLocalRoster ? row.participant : undefined));
        const own = new Set([person, racer].filter(Boolean).flatMap(identityText).map(printedIdentity));
        const hidesIdentity = (value, role, designated) => {
          if (role === "points" || role === "result") return false;
          const identity = team ? designated : role === "participant";
          if (identity && (hide || teamHidden)) return true;
          const text = printedIdentity(value);
          if (identity && member) return !name || name !== text;
          if (identity && team && name === text) return false;
          if (row.participant != null && !hide && !member && !teamHidden &&
              (identity || own.has(text))) return false;
          return teamText.has(text) || hiddenText.has(text);
        };
        if (row.cells) row.cells = row.cells.map((value, index) =>
          hidesIdentity(value, roles[index], index === column) ? "Hidden racer" : value);
        printedRows.add(row);
        redactPrinted(row, (value, label) =>
          hidesIdentity(value, headings.get(label) ?? printedRole({label}), label === table.columns?.[column]?.label));
        if (hide) delete row.participant;
      }
    }
  }

  // Keep structural IDs so results and organization relationships still resolve.
  for (const team of privateOrganizations) {
    Object.assign(team, {name:"Hidden team"});
    for (const key of Object.keys(team)) if (!["id", "kind", "name", "parent"].includes(key)) delete team[key];
  }
  for (const team of privateEntrants) {
    Object.assign(team, {name:"Hidden team"});
    for (const key of Object.keys(team)) {
      if (!["id", "type", "name", "members", "divisions", "class_divisions", "handicap"].includes(key)) delete team[key];
    }
  }

  function redact(value) {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      // Arrays inside extension arrays have no field name.
      for (let i = value.length - 1; i >= 0; i--) {
        if (marked(value[i])) value.splice(i, 1);
        else redact(value[i]);
      }
      return;
    }
    if (teamText.size && !printedRows.has(value)) redactPrinted(value, cell => teamText.has(printedIdentity(cell)));
    for (const [key, child] of Object.entries(value)) {
      if (marked(child) || (key === "source" && privateSource(child)) ||
          (key === "team" && teamText.has(printedIdentity(child))) ||
          ((key === "source" || citationKeys.includes(key)) && sources.has(child))) {
        delete value[key];
      } else if (Array.isArray(child)) {
        const kept = child.filter(item => {
          if (marked(item) || (key === "sources" && privateSource(item))) return false;
          if (key === "participants") return !withheld.has(item?.id);
          if (key === "members" || key === "seeds") return !withheld.has(item) && !withheld.has(item?.participant);
          if (!item || typeof item !== "object") return true;
          return !withheld.has(item.participant) && !withheld.has(item.member) &&
            !(key === "protests" && (withheld.has(item.by) || withheld.has(item.against))) &&
            !(key === "rulings" && withheld.has(item.scope?.participant)) &&
            !(key === "entries" && !doc.participants && (privateIds.has(item.participant) || privateIds.has(item.racer)));
        });
        if (child.length && !kept.length && (key === "seeds" || key === "rulings")) {
          delete value[key];
          continue;
        }
        value[key] = kept;
        for (const item of kept) redact(item);
      } else if (withheld.has(child?.participant)) delete value[key];
      else redact(child);
    }
  }
  redact(doc);
  // A field total requires either its citation or independent field evidence.
  if (doc.field_size_evidence && !doc.field_size_evidence.source) {
    delete doc.field_size_evidence;
    if (!doc.evidence?.participants) delete doc.field_size;
  }
  return data.normalize(doc);
}

exports.eventRaces = data.eventRaces;
exports.upgrade = data.upgrade;
exports.validate = data.validate;
exports.inspect = data.inspect;
exports.inspectRaces = data.inspectRaces;
exports.checkFiles = checkFiles;
exports.refreshCatalogue = data.refreshCatalogue;
exports.refreshCatalogueFile = refreshCatalogueFile;
exports.packCollection = packCollection;
exports.verifyCollection = verifyCollection;
exports.auditCollection = auditCollection;
exports.auditRecords = require("./archive-audit.js").auditRecords;
exports.mergeRacers = mergeRacers;
exports.splitRacers = splitRacers;
exports.redactedCopy = redactedCopy;
