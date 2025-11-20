// ABOUTME: Main Expo app with role-based routing for check-in monitor
// ABOUTME: Routes admin users to dashboard, client users to check-in screen

import React, { useState, useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { api } from './src/services/api';
import { setupNotificationHandler, registerDeviceForNotifications } from './src/services/notifications';
import AdminDashboard from './src/screens/AdminDashboard';
import ClientCheckIn from './src/screens/ClientCheckIn';

export default function App() {
  const [email, setEmail] = useState('admin@example.com');
  const [password, setPassword] = useState('admin123');
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [userRole, setUserRole] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [loggingIn, setLoggingIn] = useState(false);

  useEffect(() => {
    // Set up notification handler
    setupNotificationHandler();

    // Try to restore session on app launch
    checkExistingSession();
  }, []);

  const checkExistingSession = async () => {
    try {
      const token = await SecureStore.getItemAsync('auth_token');
      if (token) {
        // Verify token is still valid by fetching profile
        const response = await api.get('/api/profile');
        if (!response.error) {
          setIsLoggedIn(true);
          setUserRole(response.role);
        } else {
          // Token expired, clear it
          await SecureStore.deleteItemAsync('auth_token');
        }
      }
    } catch (error) {
      console.error('Session restore error:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async () => {
    try {
      setLoggingIn(true);
      const response = await api.login(email, password);

      if ('error' in response) {
        Alert.alert('Login Failed', response.error);
      } else {
        await SecureStore.setItemAsync('auth_token', response.token);
        setIsLoggedIn(true);
        setUserRole(response.role);

        // Register device for push notifications after successful login
        await registerDeviceForNotifications();

        Alert.alert('Success', `Logged in as ${response.role}`);
      }
    } catch (error: any) {
      Alert.alert('Error', 'Failed to connect to server');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await api.logout();
    setIsLoggedIn(false);
    setUserRole('');
    Alert.alert('Success', 'Logged out');
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#007AFF" />
        <Text style={styles.loadingText}>Loading...</Text>
      </View>
    );
  }

  if (!isLoggedIn) {
    return (
      <View style={styles.container}>
        <StatusBar style="auto" />

        <View style={styles.loginContainer}>
          <Text style={styles.title}>🔐 Check-In Monitor</Text>
          <Text style={styles.subtitle}>Cloudflare Edge + Expo</Text>

          <View style={styles.loginSection}>
            <Text style={styles.sectionTitle}>Login</Text>
            <TextInput
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              placeholder="Email"
              autoCapitalize="none"
              keyboardType="email-address"
            />
            <TextInput
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              placeholder="Password"
              secureTextEntry
            />
            <TouchableOpacity
              style={[styles.button, loggingIn && styles.buttonDisabled]}
              onPress={handleLogin}
              disabled={loggingIn}
            >
              {loggingIn ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.buttonText}>Login</Text>
              )}
            </TouchableOpacity>

            <View style={styles.credentialsHint}>
              <Text style={styles.hintText}>Test Credentials:</Text>
              <Text style={styles.hintText}>Admin: admin@example.com / admin123</Text>
              <Text style={styles.hintText}>User: user@example.com / user123</Text>
            </View>
          </View>
        </View>
      </View>
    );
  }

  // Role-based routing
  if (userRole === 'admin') {
    return <AdminDashboard onLogout={handleLogout} />;
  } else {
    return <ClientCheckIn onLogout={handleLogout} />;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f5f5f5',
  },
  loadingText: {
    marginTop: 10,
    fontSize: 16,
    color: '#666',
  },
  loginContainer: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
  },
  title: {
    fontSize: 32,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 5,
    color: '#333',
  },
  subtitle: {
    fontSize: 14,
    textAlign: 'center',
    color: '#666',
    marginBottom: 40,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 15,
    color: '#333',
  },
  loginSection: {
    backgroundColor: 'white',
    padding: 20,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  input: {
    borderWidth: 1,
    borderColor: '#ddd',
    padding: 12,
    borderRadius: 8,
    marginBottom: 12,
    fontSize: 16,
    backgroundColor: '#f9f9f9',
  },
  button: {
    backgroundColor: '#007AFF',
    padding: 15,
    borderRadius: 8,
    alignItems: 'center',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
  },
  credentialsHint: {
    marginTop: 15,
    padding: 10,
    backgroundColor: '#f0f0f0',
    borderRadius: 8,
  },
  hintText: {
    fontSize: 12,
    color: '#666',
    marginBottom: 2,
  },
});
