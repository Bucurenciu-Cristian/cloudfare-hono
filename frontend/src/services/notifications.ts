// ABOUTME: Push notification service for Expo with permission handling
// ABOUTME: Manages device registration and notification setup for check-in alerts

import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { api } from './api';

const DEVICE_ID_KEY = 'device_id';

// Configure how notifications are handled when app is in foreground
export function setupNotificationHandler() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

// Get or create a unique device ID
export async function getDeviceId(): Promise<string> {
  let deviceId = await SecureStore.getItemAsync(DEVICE_ID_KEY);
  
  if (!deviceId) {
    // Generate a simple UUID-like string
    deviceId = `${Date.now()}-${Math.random().toString(36).substring(2, 15)}`;
    await SecureStore.setItemAsync(DEVICE_ID_KEY, deviceId);
  }
  
  return deviceId;
}

// Request push notification permissions and get Expo Push Token
export async function registerForPushNotifications(): Promise<string | null> {
  if (!Device.isDevice) {
    console.warn('Push notifications only work on physical devices');
    return null;
  }

  try {
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      console.warn('Push notification permission denied');
      return null;
    }

    const tokenData = await Notifications.getExpoPushTokenAsync();
    return tokenData.data;
  } catch (error) {
    console.error('Error getting push token:', error);
    return null;
  }
}

// Complete registration: Get device ID, request permissions, register with backend
export async function registerDeviceForNotifications(): Promise<boolean> {
  try {
    const deviceId = await getDeviceId();
    const expoPushToken = await registerForPushNotifications();
    
    // Register even if no push token (user might enable later)
    const result = await api.registerDevice(deviceId, expoPushToken);
    
    if (result.success) {
      console.log('Device registered successfully');
      return true;
    } else {
      console.error('Failed to register device:', result.error);
      return false;
    }
  } catch (error) {
    console.error('Device registration error:', error);
    return false;
  }
}
