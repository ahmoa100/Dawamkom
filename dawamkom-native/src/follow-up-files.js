import * as DocumentPicker from 'expo-document-picker';
import {File} from 'expo-file-system';
import {employeeRequest, origin} from '../api';
import {downloadFile, fileExtensions} from './downloaded-file';

const maxBytes = 2 * 1024 * 1024;
const acceptedExtensions = {pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png'};

function attachmentError(code) {
  return Object.assign(new Error(code), {code});
}

function validatedFile(asset) {
  const name = asset.name?.trim();
  if (!name || name.length > 180 || !asset.uri) throw attachmentError('unsupportedAttachment');
  let mime = asset.mimeType?.toLowerCase();
  if (!mime || mime === 'application/octet-stream') mime = acceptedExtensions[name.split('.').pop().toLowerCase()];
  if (!Object.hasOwn(fileExtensions, mime)) throw attachmentError('unsupportedAttachment');
  const file = new File(asset.uri);
  const size = file.size ?? asset.size;
  if (!Number.isSafeInteger(size) || size <= 0) throw attachmentError('unsupportedAttachment');
  if (size > maxBytes) throw attachmentError('attachmentTooLarge');
  return {file, name, mime, size};
}

export async function pickFollowUpAttachment() {
  const result = await DocumentPicker.getDocumentAsync({type: Object.keys(fileExtensions), multiple: false, copyToCacheDirectory: true});
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  const {name, mime, size} = validatedFile(asset);
  return {uri: asset.uri, name, mimeType: mime, size};
}

export async function postFollowUpComment(workspace, {itemId, expectedVersion, text, attachment}) {
  const body = {operation: 'comment', itemId, expectedVersion, text: text.trim()};
  if (attachment) {
    const {file, name, mime} = validatedFile(attachment);
    body.attachment = {name, mime, data: await file.base64()};
  }
  return employeeRequest(workspace, 'follow-up/tickets', body);
}

export async function openFollowUpAttachment(workspace, itemId, comment) {
  const url = new URL(workspace.prefix + '/api/employee/follow-up/attachment', origin);
  url.searchParams.set('itemId', itemId);
  url.searchParams.set('commentId', comment.id);
  url.searchParams.set('view', 'inline');
  const {file, mime} = await downloadFile(url, comment.attachment.name, 'dawamkom-ticket-files');
  await File.preview(file, {mimeType: mime, title: comment.attachment.name});
}
