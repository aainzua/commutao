import { DeviceEventEmitter, NativeModules, PermissionsAndroid, Platform } from 'react-native';

const { Commutao } = NativeModules;

export const loadState = async () => JSON.parse((await Commutao.load()) || 'null');
export const saveState = (state) => Commutao.save(JSON.stringify(state));

export const readInbox = async () => JSON.parse(await Commutao.inbox());
export const acknowledge = (entries) =>
  Commutao.acknowledge(JSON.stringify(entries.map((e) => e.id)));
export const onInbox = (listener) => DeviceEventEmitter.addListener('inboxChanged', listener);

export const configureReminder = (config) => Commutao.configureReminder(JSON.stringify(config));

/** Android 13 o superior pide permiso para mostrar avisos. */
export async function askNotifications() {
  if (Platform.OS !== 'android' || Platform.Version < 33) return true;
  const result = await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS');
  return result === PermissionsAndroid.RESULTS.GRANTED;
}

/** Devuelve null si se cancela el selector de ficheros. */
export const exportBackup = (state, date) =>
  Commutao.exportBackup(`commutao-${date}.json`, JSON.stringify(state, null, 2));
export const importBackup = () => Commutao.importBackup();

export const appVersion = Commutao.version;
/** Última versión publicada en GitHub, o null si no hay ninguna. */
export const latestRelease = async () => JSON.parse((await Commutao.latestRelease()) || 'null');
export const installUpdate = (release) => Commutao.installUpdate(release.apk, release.sums);
