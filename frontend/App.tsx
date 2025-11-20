// ABOUTME: Main Expo app with login UI and API testing functionality
// ABOUTME: Demonstrates JWT authentication with Cloudflare Workers backend

import React, { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Alert,
} from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { api } from './src/services/api';

export default function App() {
  const [logs, setLogs] = useState<string>('');
  const [email, setEmail] = useState('admin@example.com');
  const [password, setPassword] = useState('admin123');
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [userRole, setUserRole] = useState<string>('');

  const log = (msg: any) => {
    const timestamp = new Date().toLocaleTimeString();
    const logMessage = typeof msg === 'string' ? msg : JSON.stringify(msg, null, 2);
    setLogs((prev) => `[${timestamp}] ${logMessage}\n\n${prev}`);
  };

  const handleLogin = async () => {
    try {
      log('Attempting login...');
      const response = await api.login(email, password);

      if ('error' in response) {
        log({ event: 'Login Failed', error: response.error });
        Alert.alert('Login Failed', response.error);
      } else {
        await SecureStore.setItemAsync('auth_token', response.token);
        setIsLoggedIn(true);
        setUserRole(response.role);
        log({
          event: 'Login Success',
          role: response.role,
          user: response.user,
        });
        Alert.alert('Success', `Logged in as ${response.role}`);
      }
    } catch (error: any) {
      log({ error: 'Network Error', details: error.message });
      Alert.alert('Error', 'Failed to connect to server');
    }
  };

  const handleLogout = async () => {
    await api.logout();
    setIsLoggedIn(false);
    setUserRole('');
    log('Logged out successfully');
    Alert.alert('Success', 'Logged out');
  };

  const fetchProfile = async () => {
    log('Fetching profile...');
    const response = await api.get('/api/profile');
    log({ endpoint: '/api/profile', response });
  };

  const fetchAdminDashboard = async () => {
    log('Fetching admin dashboard...');
    const response = await api.get('/api/admin/dashboard');
    log({ endpoint: '/api/admin/dashboard', response });
  };

  const fetchAdminUsers = async () => {
    log('Fetching admin users list...');
    const response = await api.get('/api/admin/users');
    log({ endpoint: '/api/admin/users', response });
  };

  const clearLogs = () => {
    setLogs('');
  };

  return (
    <View style={styles.container}>
      <StatusBar style="auto" />
      <ScrollView style={styles.scrollView} contentContainerStyle={styles.scrollContent}>
        <Text style={styles.title}>🔐 Cloudflare Edge Auth</Text>
        <Text style={styles.subtitle}>Hono + D1 + JWT + Expo MVP</Text>

        {!isLoggedIn ? (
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
            <TouchableOpacity style={styles.button} onPress={handleLogin}>
              <Text style={styles.buttonText}>Login</Text>
            </TouchableOpacity>

            <View style={styles.credentialsHint}>
              <Text style={styles.hintText}>Test Credentials:</Text>
              <Text style={styles.hintText}>Admin: admin@example.com / admin123</Text>
              <Text style={styles.hintText}>User: user@example.com / user123</Text>
            </View>
          </View>
        ) : (
          <View style={styles.actionsSection}>
            <Text style={styles.sectionTitle}>
              Welcome! (Role: {userRole})
            </Text>

            <TouchableOpacity style={styles.button} onPress={fetchProfile}>
              <Text style={styles.buttonText}>📄 Fetch Profile (User)</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.button, styles.adminButton]}
              onPress={fetchAdminDashboard}
            >
              <Text style={styles.buttonText}>🔐 Admin Dashboard</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.button, styles.adminButton]}
              onPress={fetchAdminUsers}
            >
              <Text style={styles.buttonText}>👥 Admin Users List</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.button, styles.logoutButton]}
              onPress={handleLogout}
            >
              <Text style={styles.buttonText}>Logout</Text>
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.logsSection}>
          <View style={styles.logHeader}>
            <Text style={styles.sectionTitle}>API Logs</Text>
            <TouchableOpacity onPress={clearLogs}>
              <Text style={styles.clearButton}>Clear</Text>
            </TouchableOpacity>
          </View>
          <ScrollView style={styles.logsContainer}>
            <Text style={styles.logsText}>{logs || 'No logs yet...'}</Text>
          </ScrollView>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: 20,
    paddingTop: 60,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 5,
    color: '#333',
  },
  subtitle: {
    fontSize: 14,
    textAlign: 'center',
    color: '#666',
    marginBottom: 30,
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
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  actionsSection: {
    backgroundColor: 'white',
    padding: 20,
    borderRadius: 12,
    marginBottom: 20,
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
    marginBottom: 10,
    alignItems: 'center',
  },
  adminButton: {
    backgroundColor: '#8B00FF',
  },
  logoutButton: {
    backgroundColor: '#FF3B30',
    marginTop: 10,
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
  logsSection: {
    backgroundColor: 'white',
    padding: 15,
    borderRadius: 12,
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  logHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  clearButton: {
    color: '#007AFF',
    fontSize: 14,
    fontWeight: '600',
  },
  logsContainer: {
    maxHeight: 300,
    backgroundColor: '#1e1e1e',
    borderRadius: 8,
    padding: 10,
  },
  logsText: {
    fontFamily: 'monospace',
    fontSize: 12,
    color: '#00ff00',
    lineHeight: 18,
  },
});
