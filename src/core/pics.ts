/**
 * Photo paths. Photos are saved in the app's own folder as "doc:photos/x.jpg" (not the full path),
 * because on iPhone the full folder path changes after every app update or reinstall — old full paths
 * then show as empty grey boxes. Old saved full paths are repaired here.
 */
import { Platform } from 'react-native';

let docDir: string | null = null;
if (Platform.OS !== 'web') {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    docDir = require('expo-file-system/legacy').documentDirectory ?? null;
  } catch {
    docDir = null;
  }
}
export function picUri(p: string): string {
  if (p.startsWith('doc:')) return (docDir ?? '') + p.slice(4);
  if (docDir && !p.startsWith(docDir)) {
    const i = p.indexOf('/Documents/photos/');
    if (i >= 0) return docDir + p.slice(i + '/Documents/'.length);
    const j = p.indexOf('/files/photos/');
    if (j >= 0) return docDir + p.slice(j + '/files/'.length);
  }
  return p;
}
/** The form saved in the data: "doc:photos/x.jpg" for photos in the app's folder. */
export function picStored(uri: string): string {
  if (docDir && uri.startsWith(docDir)) return 'doc:' + uri.slice(docDir.length);
  return uri;
}

/** Private photos (chat photos on the server) are opened with a temporary link. Server mode fills this in. */
export const picResolvers: { chat?: (path: string) => Promise<string>; ticket?: (path: string) => Promise<string> } = {};
