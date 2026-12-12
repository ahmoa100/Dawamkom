import {File} from 'expo-file-system';
import {origin} from '../api';
import {downloadFile} from './downloaded-file';

const attachmentMime = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

export async function openRequestAttachment(workspace, request, signal) {
  const name = request.attachmentName;
  const extension = name?.match(/\.([a-z]+)$/i)?.[1].toLowerCase();
  if (!Object.hasOwn(attachmentMime, extension)) throw Error('Unsupported request attachment');
  const url = new URL(workspace.prefix + '/api/employee/request-attachment/' + encodeURIComponent(request.id), origin);
  const {file, mime} = await downloadFile(url, name, 'dawamkom-request-files', undefined, {
    attachmentType: {mime: attachmentMime[extension], extension: extension === 'jpeg' ? 'jpg' : extension},
    maxBytes: 2 * 1024 * 1024,
    signal,
  });
  if (!signal.aborted) await File.preview(file, {mimeType: mime, title: name});
}
