import {Directory, File, Paths} from 'expo-file-system';
import {origin} from '../api';

export const fileExtensions = {'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg'};
function documentFile(folder, title, extension, isAttachment) {
  const titlePart = String(title ?? '').replace(/[\\/\u0000-\u001f\u007f]/g, '_').trim();
  const existing = titlePart.match(isAttachment ? /\.(pdf|png|jpe?g|gif|svg|docx?)$/i : /\.(pdf|png|jpe?g)$/i);
  const clean = existing ? titlePart.slice(0, -existing[0].length) : titlePart;
  const fileExtension = existing && existing[1].toLowerCase().replace('jpeg', 'jpg') === extension ? existing[1] : extension;
  const encoder = new TextEncoder();
  let stem = '', length = 0;
  for (const character of clean) {
    length += encoder.encode(character).length;
    if (length > 230) break;
    stem += character;
  }
  stem = stem || 'document';
  let file = new File(folder, stem + '.' + fileExtension);
  for (let suffix = 2; file.exists; suffix++) file = new File(folder, stem + ' (' + suffix + ').' + fileExtension);
  return file;
}

export function downloadDocument(workspace, item, shareFolder) {
  const url = new URL(workspace.prefix + '/api/documents', origin);
  url.searchParams.set('id', item.id);
  return downloadFile(url, item.name, 'dawamkom-documents', shareFolder);
}

export async function downloadFile(url, name, cacheName, shareFolder, {attachmentType, maxBytes, signal} = {}) {
  const result = await fetch(url.href, {credentials: 'include', signal});
  const contentType = result.headers.get('content-type')?.split(';')[0];
  const type = attachmentType
    ? (contentType === 'application/octet-stream' ? attachmentType : null)
    : Object.hasOwn(fileExtensions, contentType) ? {mime: contentType, extension: fileExtensions[contentType]} : null;
  if (!result.ok || !type) throw Error('Unsupported or unavailable document');
  if (maxBytes && Number(result.headers.get('content-length')) > maxBytes) throw Error('Document exceeds size limit');
  const bytes = new Uint8Array(await result.arrayBuffer());
  if (signal?.aborted) throw Error('Download cancelled');
  if (maxBytes && (!bytes.length || bytes.length > maxBytes)) throw Error('Invalid document size');
  const folder = shareFolder ?? new Directory(Paths.cache, cacheName);
  if (!shareFolder) {
    folder.create({idempotent: true});
    for (const cached of folder.list()) {
      if (cached instanceof File && cached.modificationTime && Date.now() - cached.modificationTime > 3600000) {
        try { cached.delete(); } catch {}
      }
    }
  }
  const file = documentFile(folder, name, type.extension, Boolean(attachmentType));
  file.create();
  try {
    file.write(bytes);
  } catch (error) {
    try { file.delete(); } catch {}
    throw error;
  }
  return {file, mime: type.mime};
}
