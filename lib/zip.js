"use strict";

const {Unzip, UnzipInflate, zipSync} = require("fflate");
const manifestPath = "collection.orr.json";
const limit = 64 * 1024 * 1024;
const maxFiles = 4096;
const encode = text => new TextEncoder().encode(text);

async function digest(bytes) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, "0")).join("");
}

// Count actual output as it arrives, independent of sizes in ZIP headers.
function unpack(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length > limit) throw Error("ZIP too large");
  const files = new Map();
  let size = 0;
  const unzip = new Unzip(file => {
    const path = file.name;
    if (files.size >= maxFiles || files.has(path) || /[\\:\0]/.test(path) ||
        path.split("/").some(part => !part || part === "." || part === "..")) {
      throw Error("Invalid or duplicate ZIP path");
    }
    files.set(path, null);
    const chunks = [];
    let length = 0;
    file.ondata = (error, chunk, final) => {
      if (error) throw error;
      size += chunk.length;
      if (size > limit) throw Error("Expanded ZIP too large");
      chunks.push(chunk);
      length += chunk.length;
      if (final) {
        const data = new Uint8Array(length);
        let offset = 0;
        for (const part of chunks) {
          data.set(part, offset);
          offset += part.length;
        }
        files.set(path, data);
      }
    };
    file.start();
  });
  unzip.register(UnzipInflate);
  for (let i = 0; i < bytes.length; i += 8192) {
    unzip.push(bytes.subarray(i, i + 8192), i + 8192 >= bytes.length);
  }
  return files;
}

function pack(files) {
  if (Object.values(files).reduce((n, bytes) => n + bytes.length, 0) > limit) throw Error("Collection too large");
  const result = zipSync(files, {mtime:new Date(2000,0,1)});
  if (result.length > limit) throw Error("Collection too large");
  return result;
}

module.exports = {pack,unpack,manifestPath,digest,limit,maxFiles,encode};
