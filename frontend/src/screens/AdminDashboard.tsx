// ABOUTME: Admin dashboard for managing check-in sessions
// ABOUTME: Displays client status, handles session creation/start/stop, polls for updates

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Picker } from '@react-native-picker/picker';
import { api } from '../services/api';

interface CheckIn {
  id: number;
  client_user_id: number;
  interval_number: number;
  deadline_at: string;
  checked_in_at: string | null;
  status: 'pending' | 'completed' | 'missed';
  client_name: string;
  client_email: string;
}

interface Session {
  id: number;
  interval_minutes: number;
  status: 'waiting' | 'active' | 'ended';
  started_at: string | null;
  ended_at: string | null;
}

export default function AdminDashboard({ onLogout }: { onLogout: () => void }) {
  const [intervalMinutes, setIntervalMinutes] = useState(1);
  const [session, setSession] = useState<Session | null>(null);
  const [checkIns, setCheckIns] = useState<CheckIn[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchCurrentSession();
    const interval = setInterval(fetchCurrentSession, 10000); // Poll every 10s
    return () => clearInterval(interval);
  }, []);

  const fetchCurrentSession = async () => {
    const response = await api.getCurrentSession();
    if (!response.error) {
      setSession(response.session);
      setCheckIns(response.checkIns || []);
    }
  };

  const handleCreateSession = async () => {
    setLoading(true);
    const response = await api.createSession(intervalMinutes);
    setLoading(false);

    if (response.error) {
      Alert.alert('Error', response.error);
    } else {
      Alert.alert('Success', `Session created with ${intervalMinutes}min interval`);
      fetchCurrentSession();
    }
  };

  const handleStartSession = async () => {
    if (!session) return;
    setLoading(true);
    const response = await api.startSession(session.id);
    setLoading(false);

    if (response.error) {
      Alert.alert('Error', response.error);
    } else {
      Alert.alert('Success', 'Session started! Clients will be notified.');
      fetchCurrentSession();
    }
  };

  const handleStopSession = async () => {
    if (!session) return;
    setLoading(true);
    const response = await api.stopSession(session.id);
    setLoading(false);

    if (response.error) {
      Alert.alert('Error', response.error);
    } else {
      Alert.alert('Success', 'Session stopped.');
      setSession(null);
      setCheckIns([]);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'completed': return '#4CAF50';
      case 'pending': return '#FFA726';
      case 'missed': return '#EF5350';
      default: return '#999';
    }
  };

  const formatDeadline = (deadlineStr: string) => {
    const deadline = new Date(deadlineStr);
    const now = new Date();
    const diff = deadline.getTime() - now.getTime();
    
    if (diff < 0) return 'Deadline passed';
    
    const minutes = Math.floor(diff / 60000);
    const seconds = Math.floor((diff % 60000) / 1000);
    return `${minutes}m ${seconds}s`;
  };

  const [time, setTime] = useState(Date.now());
  useEffect(() => {
    const interval = setInterval(() => setTime(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <ScrollView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Admin Dashboard</Text>
        <TouchableOpacity onPress={onLogout} style={styles.logoutBtn}>
          <Text style={styles.logoutText}>Logout</Text>
        </TouchableOpacity>
      </View>

      {!session && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Create New Session</Text>
          
          <Text style={styles.label}>Check-in Interval:</Text>
          <View style={styles.pickerContainer}>
            <Picker
              selectedValue={intervalMinutes}
              onValueChange={(value) => setIntervalMinutes(value)}
              style={styles.picker}
            >
              <Picker.Item label="1 minute (testing)" value={1} />
              <Picker.Item label="15 minutes" value={15} />
              <Picker.Item label="30 minutes" value={30} />
              <Picker.Item label="1 hour" value={60} />
              <Picker.Item label="2 hours" value={120} />
              <Picker.Item label="4 hours" value={240} />
            </Picker>
          </View>

          <TouchableOpacity
            style={[styles.button, styles.createBtn]}
            onPress={handleCreateSession}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.buttonText}>Create Session</Text>
            )}
          </TouchableOpacity>
        </View>
      )}

      {session && session.status === 'waiting' && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Session Created</Text>
          <Text style={styles.infoText}>
            Interval: {session.interval_minutes} minutes
          </Text>
          
          <TouchableOpacity
            style={[styles.button, styles.startBtn]}
            onPress={handleStartSession}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.buttonText}>Start Session</Text>
            )}
          </TouchableOpacity>
        </View>
      )}

      {session && session.status === 'active' && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Active Session</Text>
          <Text style={styles.infoText}>
            Interval: {session.interval_minutes} minutes
          </Text>
          <Text style={styles.infoText}>
            Started: {new Date(session.started_at!).toLocaleTimeString()}
          </Text>

          <TouchableOpacity
            style={[styles.button, styles.stopBtn]}
            onPress={handleStopSession}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.buttonText}>Stop Session</Text>
            )}
          </TouchableOpacity>

          <View style={styles.clientsSection}>
            <Text style={styles.clientsTitle}>
              Client Status ({checkIns.length})
            </Text>
            
            {checkIns.length === 0 ? (
              <Text style={styles.emptyText}>No clients in session</Text>
            ) : (
              checkIns.map((checkIn) => (
                <View
                  key={checkIn.id}
                  style={[
                    styles.clientCard,
                    { borderLeftColor: getStatusColor(checkIn.status) },
                  ]}
                >
                  <View style={styles.clientHeader}>
                    <Text style={styles.clientName}>{checkIn.client_name}</Text>
                    <View
                      style={[
                        styles.statusBadge,
                        { backgroundColor: getStatusColor(checkIn.status) },
                      ]}
                    >
                      <Text style={styles.statusText}>
                        {checkIn.status.toUpperCase()}
                      </Text>
                    </View>
                  </View>
                  
                  <Text style={styles.clientEmail}>{checkIn.client_email}</Text>
                  <Text style={styles.clientInfo}>
                    Interval #{checkIn.interval_number}
                  </Text>
                  
                  {checkIn.status === 'pending' && (
                    <Text style={styles.countdown}>
                      ⏱ {formatDeadline(checkIn.deadline_at)}
                    </Text>
                  )}
                  
                  {checkIn.checked_in_at && (
                    <Text style={styles.checkedInTime}>
                      ✓ Checked in at{' '}
                      {new Date(checkIn.checked_in_at).toLocaleTimeString()}
                    </Text>
                  )}
                </View>
              ))
            )}
          </View>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    paddingTop: 60,
    backgroundColor: '#8B00FF',
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#fff',
  },
  logoutBtn: {
    padding: 8,
  },
  logoutText: {
    color: '#fff',
    fontSize: 16,
  },
  card: {
    backgroundColor: '#fff',
    margin: 15,
    padding: 20,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  cardTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 15,
    color: '#333',
  },
  label: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 8,
    color: '#333',
  },
  pickerContainer: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    marginBottom: 20,
    overflow: 'hidden',
  },
  picker: {
    height: 50,
  },
  button: {
    padding: 15,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 10,
  },
  createBtn: {
    backgroundColor: '#8B00FF',
  },
  startBtn: {
    backgroundColor: '#4CAF50',
  },
  stopBtn: {
    backgroundColor: '#EF5350',
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  infoText: {
    fontSize: 14,
    color: '#666',
    marginBottom: 5,
  },
  clientsSection: {
    marginTop: 20,
    borderTopWidth: 1,
    borderTopColor: '#eee',
    paddingTop: 15,
  },
  clientsTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 15,
    color: '#333',
  },
  emptyText: {
    textAlign: 'center',
    color: '#999',
    fontSize: 14,
    padding: 20,
  },
  clientCard: {
    backgroundColor: '#f9f9f9',
    padding: 15,
    borderRadius: 8,
    marginBottom: 10,
    borderLeftWidth: 4,
  },
  clientHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 5,
  },
  clientName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: 'bold',
  },
  clientEmail: {
    fontSize: 13,
    color: '#666',
    marginBottom: 5,
  },
  clientInfo: {
    fontSize: 12,
    color: '#999',
    marginBottom: 5,
  },
  countdown: {
    fontSize: 14,
    color: '#FFA726',
    fontWeight: '600',
    marginTop: 5,
  },
  checkedInTime: {
    fontSize: 12,
    color: '#4CAF50',
    marginTop: 5,
  },
});
