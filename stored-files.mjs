// Uploaded files (documents, attachments, photos) live inside the company record as long text. Rewriting them on every
// small save made each punch or approval send tens of megabytes to the database. These helpers swap long text for a short
// reference on the way out and put it back on the way in, so the rest of the app never sees a reference.
import {createHash} from 'node:crypto';

const prefix = 'dawamkom-file:v1:';
const reference = /^dawamkom-file:v1:([a-f0-9]{64})$/;
export const storedFileMinimum = 8192;

// Returns the same value when nothing inside it changes, so untouched parts are never copied.
function replaceStrings(value, replace) {
  if (typeof value === 'string') return replace(value);
  if (!value || typeof value !== 'object') return value;
  let copy = null;
  for (const key of Array.isArray(value) ? value.keys() : Object.keys(value)) {
    const next = replaceStrings(value[key], replace);
    if (next !== value[key]) {
      copy ??= Array.isArray(value) ? [...value] : {...value};
      copy[key] = next;
    }
  }
  return copy ?? value;
}

// known: Map of text to its hash, kept between saves so unchanged files are not hashed again.
export function detachFiles(company, known) {
  const files = new Map();
  const {storedFiles: _, ...record} = company;
  const slim = replaceStrings(record, text => {
    // Text that merely looks like a reference is stored as a file too, so a reference in the record is always ours.
    if (text.length < storedFileMinimum && !text.startsWith(prefix)) return text;
    let hash = known.get(text);
    if (!hash) known.set(text, hash = createHash('sha256').update(text).digest('hex'));
    files.set(hash, text);
    return prefix + hash;
  });
  return {record: files.size ? {...slim, storedFiles: [...files.keys()]} : slim, files};
}

export function attachFiles(company, files) {
  const {storedFiles, ...record} = company;
  if (!storedFiles) return company;
  const listed = new Set(storedFiles);
  return replaceStrings(record, text => {
    const hash = text.match(reference)?.[1];
    if (!hash || !listed.has(hash)) return text;
    if (!files.has(hash)) throw new Error('A stored file is missing.');
    return files.get(hash);
  });
}
