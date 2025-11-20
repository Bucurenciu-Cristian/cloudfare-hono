// ABOUTME: Client check-in screen with countdown timer and window validation
// ABOUTME: Polls server for current check-in status and enables button during 5-minute window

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
import { api } from '../services/api';

interface CheckIn {
  id: number;
  session_id: number;
  interval_number: number;
  deadline_at: string;
  checked_in_at: string | null;
  status: 'pending' | 'completed' | 'missed';
}

interface Session {
  id: number;
  interval_minutes: number;
  status: 'active' | 'waiting' | 'ended';
}

type WindowState = 'NO_SESSION' | 'WAITING' | 'WINDOW_OPEN' | 'CHECKED_IN' | 'MISSED' | 'WINDOW_CLOSED';

export default function ClientCheckIn({ onLogout }: { onLogout: () => void }) {
  const [session, setSession] = useState<Session | null>(null);
  const [checkIn, setCheckIn] = useState<CheckIn | null>(null);
  const [windowState, setWindowState] = useState<WindowState>('NO_SESSION');
  const [loading, setLoading] = useState(false);
  const [timeRemaining, setTimeRemaining] = useState('');

  useEffect(() => {
    fetchCheckInStatus();
    const interval = setInterval(fetchCheckInStatus, 10000); // Poll every 10s
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const interval = setInterval(updateWindowState, 1000); // Update UI every second
    return () => clearInterval(interval);
  }, [checkIn]);

  const fetchCheckInStatus = async () => {
    const response = await api.getCurrentCheckIn();
    
    if (response.error) {
      console.error('Error fetching check-in:', response.error);
      return;
    }

    setSession(response.session);
    setCheckIn(response.checkIn);
    updateWindowState();
  };

  const updateWindowState = () => {
    if (!session || !checkIn) {
      setWindowState('NO_SESSION');
      setTimeRemaining('');
      return;
    }

    const now = Date.now();
    const deadline = new Date(checkIn.deadline_at).getTime();
    const windowStart = deadline - (5 * 60 * 1000); // 5 minutes before

    if (checkIn.status === 'completed') {
      setWindowState('CHECKED_IN');
      setTimeRemaining('');
    } else if (checkIn.status === 'missed') {
      setWindowState('MISSED');
      setTimeRemaining('');
    } else if (now >= windowStart && now <= deadline) {
      setWindowState('WINDOW_OPEN');
      const remaining = deadline - now;
      const minutes = Math.floor(remaining / 60000);
      const seconds = Math.floor((remaining % 60000) / 1000);
      setTimeRemaining(`${minutes}m ${seconds}s remaining`);
    } else if (now < windowStart) {
      setWindowState('WAITING');
      const remaining = windowStart - now;
      const hours = Math.floor(remaining / 3600000);
      const minutes = Math.floor((remaining % 3600000) / 60000);
      const seconds = Math.floor((remaining % 60000) / 1000);
      
      if (hours > 0) {
        setTimeRemaining(`${hours}h ${minutes}m ${seconds}s`);
      } else {
        setTimeRemaining(`${minutes}m ${seconds}s`);
      }
    } else {
      setWindowState('WINDOW_CLOSED');
      setTimeRemaining('Waiting for server update...');
    }
  };

  const handleCheckIn = async () => {
    if (!checkIn || windowState !== 'WINDOW_OPEN') return;

    setLoading(true);
    const response = await api.completeCheckIn(checkIn.id);
    setLoading(false);

    if (response.error) {
      Alert.alert('Check-In Failed', response.error);
    } else {
      Alert.alert('Success!', 'Checked in successfully!');
      fetchCheckInStatus();
    }
  };

  const getWindowStateColor = () => {
    switch (windowState) {
      case 'WINDOW_OPEN': return '#4CAF50';
      case 'CHECKED_IN': return '#2196F3';
      case 'WAITING': return '#FFA726';
      case 'MISSED': return '#EF5350';
      default: return '#999';
    }
  };

  const getWindowStateText = () => {
    switch (windowState) {
      case 'NO_SESSION': return 'No Active Session';
      case 'WAITING': return 'Window Opens In';
      case 'WINDOW_OPEN': return 'CHECK IN NOW!';
      case 'CHECKED_IN': return 'Checked In ✓';
      case 'MISSED': return 'Missed Check-In';
      case 'WINDOW_CLOSED': return 'Window Closed';
      default: return 'Unknown';
    }
  };

  return (
    <View style={styles.container}>
      <View style={[styles.header, { backgroundColor: getWindowStateColor() }]}>
        <Text style={styles.headerTitle}>Client Check-In</Text>
        <TouchableOpacity onPress={onLogout}>
          <Text style={styles.logoutText}>Logout</Text>
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.content}>
        {!session && (
          <View style={styles.card}>
            <Text style={styles.emptyTitle}>No Active Session</Text>
            <Text style={styles.emptyText}>
              Waiting for admin to start a check-in session...
            </Text>
          </View>
        )}

        {session && (
          <>
            <View style={styles.sessionCard}>
              <Text style={styles.sessionTitle}>Session Active</Text>
              <Text style={styles.sessionInfo}>
                Check-in interval: {session.interval_minutes} minutes
              </Text>
              {checkIn && (
                <Text style={styles.sessionInfo}>
                  Current interval: #{checkIn.interval_number}
                </Text>
              )}
            </View>

            <View style={[styles.statusCard, { backgroundColor: getWindowStateColor() }]}>
              <Text style={styles.statusText}>{getWindowStateText()}</Text>
              {timeRemaining && (
                <Text style={styles.timerText}>{timeRemaining}</Text>
              )}
            </View>

            {windowState === 'WINDOW_OPEN' && checkIn && (
              <TouchableOpacity
                style={[styles.checkInButton, loading && styles.buttonDisabled]}
                onPress={handleCheckIn}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#fff" size="large" />
                ) : (
                  <>
                    <Text style={styles.checkInButtonText}>CHECK IN NOW</Text>
                    <Text style={styles.checkInButtonSubtext}>
                      Tap to complete check-in
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            )}

            {windowState === 'WAITING' && (
              <View style={styles.waitingCard}>
                <Text style={styles.waitingTitle}>⏳ Waiting</Text>
                <Text style={styles.waitingText}>
                  The check-in window will open 5 minutes before the deadline.
                </Text>
                <Text style={styles.waitingText}>
                  Window opens in: {timeRemaining}
                </Text>
              </View>
            )}

            {windowState === 'CHECKED_IN' && checkIn?.checked_in_at && (
              <View style={styles.successCard}>
                <Text style={styles.successTitle}>✓ Checked In</Text>
                <Text style={styles.successText}>
                  You checked in at{' '}
                  {new Date(checkIn.checked_in_at).toLocaleTimeString()}
                </Text>
                <Text style={styles.successSubtext}>
                  Next check-in will be in approximately{' '}
                  {session.interval_minutes} minutes.
                </Text>
              </View>
            )}

            {windowState === 'MISSED' && (
              <View style={styles.missedCard}>
                <Text style={styles.missedTitle}>⚠ Missed Check-In</Text>
                <Text style={styles.missedText}>
                  You missed the check-in window.
                </Text>
                <Text style={styles.missedSubtext}>
                  The admin has been notified. Next interval will start shortly.
                </Text>
              </View>
            )}
          </>
        )}
      </ScrollView>
    </View>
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
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#fff',
  },
  logoutText: {
    color: '#fff',
    fontSize: 16,
  },
  content: {
    flex: 1,
  },
  card: {
    backgroundColor: '#fff',
    margin: 15,
    padding: 30,
    borderRadius: 12,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 10,
  },
  emptyText: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
  },
  sessionCard: {
    backgroundColor: '#fff',
    margin: 15,
    marginBottom: 10,
    padding: 20,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  sessionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 10,
  },
  sessionInfo: {
    fontSize: 14,
    color: '#666',
    marginBottom: 5,
  },
  statusCard: {
    margin: 15,
    marginTop: 0,
    padding: 30,
    borderRadius: 12,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 5,
  },
  statusText: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 10,
  },
  timerText: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#fff',
    fontVariant: ['tabular-nums'],
  },
  checkInButton: {
    backgroundColor: '#4CAF50',
    margin: 15,
    padding: 30,
    borderRadius: 12,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  checkInButtonText: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 5,
  },
  checkInButtonSubtext: {
    fontSize: 14,
    color: '#fff',
    opacity: 0.9,
  },
  waitingCard: {
    backgroundColor: '#fff',
    margin: 15,
    padding: 20,
    borderRadius: 12,
    alignItems: 'center',
  },
  waitingTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#FFA726',
    marginBottom: 10,
  },
  waitingText: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
    marginBottom: 5,
  },
  successCard: {
    backgroundColor: '#fff',
    margin: 15,
    padding: 20,
    borderRadius: 12,
    alignItems: 'center',
  },
  successTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#4CAF50',
    marginBottom: 10,
  },
  successText: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
    marginBottom: 5,
  },
  successSubtext: {
    fontSize: 12,
    color: '#999',
    textAlign: 'center',
  },
  missedCard: {
    backgroundColor: '#fff',
    margin: 15,
    padding: 20,
    borderRadius: 12,
    alignItems: 'center',
  },
  missedTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#EF5350',
    marginBottom: 10,
  },
  missedText: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
    marginBottom: 5,
  },
  missedSubtext: {
    fontSize: 12,
    color: '#999',
    textAlign: 'center',
  },
});
