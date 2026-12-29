import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { createClient } from '@supabase/supabase-js';
import * as XLSX from 'xlsx-js-style';
import L from 'leaflet';
import html2pdf from 'html2pdf.js';
import 'leaflet/dist/leaflet.css';
import './tailwind.css';

// Preserve the globals expected by the original classic attendance script.
window.supabase = { createClient };
window.XLSX = XLSX;
window.L = L;
window.html2pdf = html2pdf;

if (Capacitor.isNativePlatform()) {
  /** Save a Base64 file into the app cache, then open Android's share/save sheet. */
  window.ksNativeSaveBase64 = async (base64, fileName, mimeType) => {
    if (!base64) throw new Error('The generated file is empty.');
    const safeName = String(fileName || 'attendance-export').replace(/[\\/:*?"<>|]/g, '_');
    const saved = await Filesystem.writeFile({
      path: safeName,
      data: base64,
      directory: Directory.Cache,
      recursive: true,
      encoding: Encoding.BASE64
    });
    await Share.share({
      title: safeName,
      text: 'KS Electro Solutions attendance export',
      url: saved.uri,
      dialogTitle: 'Save or share attendance file'
    });
    return saved.uri;
  };

  window.ksNativeSaveBlob = async (blob, fileName, mimeType) => {
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error || new Error('Could not read export file.'));
      reader.readAsDataURL(blob);
    });
    const base64 = dataUrl.split(',')[1] || '';
    return window.ksNativeSaveBase64(base64, fileName, mimeType || blob.type || 'application/octet-stream');
  };
}
// app.js remains a classic script because its global functions are called by the existing HTML.
const appScript = document.createElement('script');
appScript.src = new URL('./app.js', document.baseURI).href;
appScript.async = false;
appScript.onerror = () => {
  const message = document.createElement('div');
  message.style.cssText = 'margin:24px;padding:16px;border-radius:12px;background:#fee2e2;color:#991b1b;font:14px system-ui';
  message.textContent = 'The attendance application could not load. Please close and reopen the app, then check your internet connection.';
  document.body.appendChild(message);
};
document.body.appendChild(appScript);
