// Defines the background task at startup (iOS may launch the app without its screen just to run it).
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import {Platform} from 'react-native';
import {employeeRequest} from '../api.js';
import {punchBackgroundTask, rememberPunchAccount, syncPunchesInBackground} from './punch-background.mjs';

const supported = ['ios', 'android'].includes(Platform.OS);

async function request(prefix, action, data) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try { return await employeeRequest({prefix}, action, data, {signal: controller.signal}); }
  finally { clearTimeout(timer); }
}

if (supported && !TaskManager.isTaskDefined(punchBackgroundTask)) {
  TaskManager.defineTask(punchBackgroundTask, async () => {
    try {
      const notices = await syncPunchesInBackground({storage: AsyncStorage, request});
      // Tell the employee the result, since they are not looking at the app.
      const permission = notices.length ? await Notifications.getPermissionsAsync().catch(() => null) : null;
      if (permission?.granted) {
        for (const notice of notices) {
          await Notifications.scheduleNotificationAsync({content: {title: 'دوامكم', body: notice.text}, trigger: null}).catch(() => {});
        }
      }
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch {
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}

// Called once a signed-in account can queue punches: remember it and make sure iOS schedules the task.
export async function enablePunchBackgroundSync(account) {
  if (!supported) return;
  await rememberPunchAccount(AsyncStorage, account);
  const status = await BackgroundTask.getStatusAsync();
  if (status !== BackgroundTask.BackgroundTaskStatus.Available) return;
  if (!(await TaskManager.isTaskRegisteredAsync(punchBackgroundTask)))
    await BackgroundTask.registerTaskAsync(punchBackgroundTask, {minimumInterval: 15});
}
