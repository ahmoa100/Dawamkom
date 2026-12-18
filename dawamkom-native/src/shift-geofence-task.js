import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import {Platform} from 'react-native';
import {employeeRequest} from '../api';
import {createShiftGeofence} from './shift-geofence.mjs';

const taskName = 'dawamkom-shift-geofence';
export const geofenceSupported = Platform.OS === 'ios' || Platform.OS === 'android';

function precise(permissions) {
  return permissions.granted && permissions.android?.accuracy !== 'coarse' && permissions.ios?.accuracy !== 'reduced';
}

export const shiftGeofence = createShiftGeofence({
  storage: AsyncStorage,
  uuid: Crypto.randomUUID,
  send: (prefix, event, signal) => employeeRequest({prefix}, 'shift-geofence/exit', event, {
    signal, headers: {'X-Dawamkom-Shift-Geofence': '1'},
  }),
  platform: {
    async permitted() {
      if (!geofenceSupported || !await Location.hasServicesEnabledAsync()) return false;
      const [foreground, background] = await Promise.all([Location.getForegroundPermissionsAsync(), Location.getBackgroundPermissionsAsync()]);
      return precise(foreground) && precise(background);
    },
    started: () => TaskManager.isTaskRegisteredAsync(taskName),
    start: region => Location.startGeofencingAsync(taskName, [region]),
    async stop() {
      if (geofenceSupported && await TaskManager.isTaskRegisteredAsync(taskName)) await TaskManager.unregisterTaskAsync(taskName);
    },
  },
});

export async function requestShiftGeofencePermission(isCurrent) {
  if (!geofenceSupported || !isCurrent()) return false;
  const foreground = await Location.requestForegroundPermissionsAsync();
  if (!precise(foreground) || !isCurrent()) return false;
  const background = await Location.requestBackgroundPermissionsAsync();
  return precise(background) && await Location.hasServicesEnabledAsync();
}

// TaskManager evaluates this module on a background launch before any view mounts.
if (geofenceSupported) TaskManager.defineTask(taskName, async ({data, error}) => {
  if (error || !data?.region?.identifier) return;
  const {eventType, region} = data;
  if (eventType === Location.GeofencingEventType.Enter) await shiftGeofence.observe(region.identifier, 'enter').catch(() => {});
  if (eventType === Location.GeofencingEventType.Exit && region.state !== Location.GeofencingRegionState.Unknown) {
    await shiftGeofence.observe(region.identifier, 'exit').catch(() => {});
  }
});
